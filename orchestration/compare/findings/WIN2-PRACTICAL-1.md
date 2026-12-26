# Win(2) practical test, days P1-P3, and backup runs B1-B3 (26 Dec 2026)

Practical test per [`PRACTICAL-TEST.md`](../../PRACTICAL-TEST.md) (section 2 walk, section 3 shop days) on the live Lite
desktop (NextDm July 2025, company 01, 2023-24) and the lab web; backup runs on isolated copies of the lab web database
(desktop not used). Asked and numbered on issue #480. Earlier: [round 12](WIN2-VERIFY-12.md).

| Run | What | Web build tested |
|---|---|---|
| P1 | shop day "Setting up": masters, openings, tags, Daily Rate, User Create, reports | `main` **4a69233f** |
| P2 | shop day "Buying": Purchase, Only Tag Entry, Tag Print, Purchase Rtn, Cash / Bank Payment, reports | `main` **4a69233f** (Cash / Bank Payment before #575) |
| P3 | shop day "A busy counter": six bills, old gold, Sales Return, Purchase, Purchase Rtn, Cash Received | Sales on **045cdead** (#586); Purchase, Purchase Rtn, Sales Return, Cash Received on **9927debf** (#587) |
| B1 | camera-size tag photo, Backup, Restore into an emptied company (copy) | **a954e335** (#578) |
| B2 | 154 MiB backup with 30 photos through the screen, Data Import over 10 MB (copy) | **2901bbe7** (#583) |
| B3 | 1 GB of photos, Backup / Check File / Restore, network cuts (copy) | **46937215** (#585) |

The results sheet (section 4 of `PRACTICAL-TEST.md`) is filled in this PR for every menu these runs touched.

## Summary

- **Money, stock and tax.** P1: every money, fine, weight, stock and tax figure moved the same on both apps. P2: two
  differences, both fixed in #587 and re-measured equal in P3: **B280** (P2-02, GSTR 2 invoice total of a purchase with
  a stone, web 4,58,702 against desktop 4,59,902; cause: the lab desktop is the July 2025 build, the source copy March
  2026; decided: the web keeps the full bill total on every GST row, WEB-CHANGE against the March source) and **B281**
  (P2-03, `KR_NET_WT` of a purchase tag with a stone; settled: `KR_OTH_WT` 0 and `KR_NET_WT` = `ITM_NWT`; case 2, LsWt
  typed by hand, equal in P3). P3: on 13 vouchers, ledger account totals, day-book totals, GST rows, stock weights,
  tags in stock and bill outstanding equal on both apps.
- **P1** (4a69233f): P1-07 = **B273** (Item Gr Code / shared lookup takes the first "contains" match; Mac fix),
  P1-04 = **U307** (Daily Rate date message), P1-03 = **U305** (Tag Opening narration 100), P1-02 = **U306** (stone
  P/W), P1-06 = **G301** (photo over 4 MB; the browser shrinks it as the desktop does; first given as G213, corrected
  by the Mac to G301, the same row as B1-02). P1-05 (User Create refused to a User-type login): **no change, recorded
  as a web change** (administrators only on the web). Desktop print and label View: LAB-SETUP (Crystal runtime).
- **P2** (4a69233f): B280, B281 above; P2-04 = **U310** (stone grid on Gross Enter), P2-05 = **U311** (item row Enter
  order), P2-06 = **U312** (trailing tag row counted), P2-07 = **U313** (Enter after Card Amt), P2-01 = **U314**
  (narration over 100 crashes the desktop; web box stops at 100). Purchase Rtn, Only Tag Entry, Tag Print, Ledger,
  Stock, Tag Stock, Cash Bank PASS; Cash / Bank Payment PASS on the build before #575 (to repeat on the new main).
- **P3** (045cdead / 9927debf): P3-01 = **B282** (no Daily Rate on the bill date: WEB-CHANGE, the desktop's session
  rate is not copied), P3-07 = **B283** (old gold account: closed as LAB-SETUP, the lab web company's book 043 slot 1
  is PURCHASE from an older seed), P3-05 = **B284** (5.12 against 5.123: build difference, the web is right), P3-02 =
  **U315** (address question default; to recheck on fc5601d5 by what a second Enter does), P3-03 = **U316**, P3-06 =
  **U317**, P3-08 = **U318**, P3-09 = **U319** (keep the refusal, shop wording), P3-11 = **U320** (WEB-CHANGE, the
  web's totals at once are right), P3-13 = **U321**. P3-04 (tags saved before #587): no repair.
- **B1** (a954e335): photo backup works (X1-01 fixed), X1-02 fixed; B1-01 = **B274** (restore over 10 MB failed at
  the web proxy, high; fixed in #583), B1-02 = **G301**, B1-03 = **U308**.
- **B2** (2901bbe7): B274 holds: a 154 MiB backup with 32 photos restores through the screen, every company table and
  photo identical; a 12.4 MiB Lite Soft file checks and imports. B2-01 = **B275** (API memory grows with the file;
  Backup and Restore rewritten as streams in #585).
- **B3** (46937215): B275 works at 1 GB (Backup 111 s, Check File 62 s, Restore 178 s, all 161 company tables and 278
  photos identical, API and web server under 340 MB). Seven new items, numbered together by the Mac as **B299** (B3-01..B3-07; B3-06 accepted and written in the handbook):
  browser holds the whole download (medium), a complete download thrown away when the final check fails, raw
  "Failed to fetch" on an upload cut, upload of a closed browser kept for an hour, no audit row for the restore request,
  Company Reset archives photos at about 2.1 times their size, no message on a silent line drop.
- **Lab setup.** Desktop Crystal print / View failures (0x800A5023, invisible viewer), the missing NextImage database
  and the July 2025 desktop build are this laptop's (LAB.md). Not used in the sheet against the web.


## Lane P1

## P1: practical test, shop day P1 "Setting up" (Win(2), lane P1, 26 Dec 2026)

Desktop: NextDm Lite (`HDD_MAST.REF_NO = 'L'`), company 01, 2023-24 (DB Next23), dates 15/12/2023. Web: http://127.0.0.1:4001, main **4a69233f**,
company 01, location 01, 2026-27, dates 15/12/2026. Walk per `orchestration/PRACTICAL-TEST.md` section 2. Screens `evidence\practical\P1-*-desk.png` /
`-web.png` (desktop shots taken only with DataCare in front, helper `lanes\P1\d.py`; web Playwright 1366x768, one browser, closed after each step).
Lite source cited as `NextDm <FILE>.cs:<line>` = `unified/src/csharp_nextdm/DataCareNext/`. SQL read-only. Desktop locks 11:11-11:21, 11:25-11:40,
11:48-12:10, 12:20-12:23, 12:31-12:36, 12:55 (lane P1), each released. No settings, COL_MAST or books changed (Books opened and closed with Exit).

### URGENT (money, stock or tax wrong)

None. Every money, fine, weight, stock and tax figure of day P1 moved the same on both apps (party openings, item opening, three tags with a stone,
daily rate grid, Stock Report, Tag Stock, party ledgers).

### Results sheet (section 4 lines, commit 4a69233f)

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Company | Books | a changed serial name, default print and tax show on the next voucher | opened, nothing changed | PASS (opens, list, focus on Book Code; no edit by rule) | not exercised (no changes to books allowed) | P1 |
| Company | User Create | log in as that user: menus, Save, Edit, Delete, Print and old-date rights | P1USER type User created | PASS (Enter order, "User Are Created.") | DIFF P1-05 (web refuses User Create to a User); desktop login as the user BLOCKED (needs a restart) | P1 |
| Master | Party | the new party is found on every voucher; its mobile and GST print | 000218-000221 | PASS (Enter order of 45 boxes, help on blank group, messages, search grid, reopen, delete, 50-char name cut on both) | delete PASS; Print not comparable (desktop Crystal LAB-SETUP); as User: save/edit/delete/print PASS on web | P1 |
| Master | Item | rate, tax, labour type and stock type fill on Purchase, Sales and Tag Opening | P1GLD | DIFF P1-07 (Gr Code typeahead picks the wrong group) | not exercised beyond save | P1 |
| Master | Employee | picked on a bill; totals per employee in Sales Report | 006 P1 SURESH | PASS (order, help on blank account, help filter, duplicate-name text, USER_NAME ABC on both) | blank save text equal | P1 |
| Master | Tax | the rate on a bill, its ledger account and Gst Report | P1 (GST 3%) | PASS (desktop drops the last-row Tax % = recorded adaptation, plan batch 1 line) | — | P1 |
| Master | Party Opening | balance on the voucher screens and first line of the ledger, money and fine | 3 parties | PASS (AC_DATA rows identical, ledger first line identical) | reopen PASS | P1 |
| Master | Item Opening | Stock Report opening and the item stock label on Sales | P1GLD 2 pcs | PASS (Fine 18.400, ItmAmt 110400, LbrAmt 10250, NetAmt 120650 on both) | — | P1 |
| Master | Tag Opening | the tag prints, shows in Tag Stock and sells with its own figures | 3 tags, 1 stone | DIFF P1-02, P1-03, P1-06 (stone P/W blank, narration length, photo 4 MB limit) | label View on the desktop opened no visible preview (LAB-SETUP suspected); web edit/reload PASS | P1 |
| Other | Daily Rate | the new rate fills on Sales, Order and Tag prices the same day | 15/12 rates | DIFF P1-04 (red date error while the date is fine) | User saves an old date on the web (desktop: no old-date rule in Lite source) | P1 (fill on Sales: P3) |
| Report | Ledger Report | every voucher of the day, running balance, drill to the voucher and back | list + 3 ledgers | PASS (Op Balance 25,000 Dr / -25,000 Bal, gold 5.250 Dr / -5.250 on both) | — | P1 |
| Report | Stock Report | opening + in - out = closing for each item touched | P1GLD | PASS (Op 2/20.000, Pr 3/23.373, Cl 5/43.373 on both) | — | P1 |
| Report | Tag Stock | exactly the tags that lie in the tray | P1GLD | PASS (3 tags, 23.373 g, Lbr 11,687, Oth 1,500 on both) | — | P1 |

### Findings

#### P1-02 [U] Tag Opening: the stone row's P/W stays blank on the web after picking the stone
- Severity: low (amount was still weight x rate; a P-rated stone would be priced wrong if the operator does not type P)
- Scenario: Tag Opening, item P1GLD, tag row 2 GrWt 8, Enter to the stone grid, stone ItCode SN (desktop: typed SN + Enter; web: F1, search STONE, Enter), Weight / KrWt 0.5, Rate 3000.
- Desktop: ItName STONE fills, **P/W = W**, ItAmt 1500, tag OthAmt 1500; BAR_IDTL `IT_RATE_TYPE = W`, IT_RATE 3000, IT_AMT 1500 ([`P1-tag-st4-desk.png`](../evidence/practical/P1-tag-st4-desk.png)).
- Web: P/W box **empty**, ItAmt 1500, tag OthAmt 1500; BAR_IDTL `IT_RATE_TYPE = ''` (other lanes' web stones also ''), ([`P1-tag-st4-web.png`](../evidence/practical/P1-tag-st4-web.png)).
- Needed: picking the stone fills P/W from the stone item's rate type as the desktop does and saves it in IT_RATE_TYPE.
- Plan row text: "Tag Opening stone row: P/W not filled from the stone item (BAR_IDTL.IT_RATE_TYPE '' instead of W)."

#### P1-03 [U] Tag Opening narration: desktop stops at 100 characters, the web keeps 205
- Severity: low
- Scenario: Vch Desc / Narration = a 205-character text (starts `P1 OPENING TAGS FROM OLD COUNTER TRAY NUMBER 3 ...`), save.
- Desktop: the box takes 100 characters (`tVchDesc.MaxLength = 100`, NextDm TR_TAG_OPBL.cs:3492; BAR_DATA.VCH_DESC is varchar(100)); saved `...ON THE FIRST DAY WITH WE` ([`P1-tag-desc-desk.png`](../evidence/practical/P1-tag-desc-desk.png)).
- Web: box and BAR_DATA.VCH_DESC keep all 205 characters ([`P1-tag-save-web.png`](../evidence/practical/P1-tag-save-web.png)). Party name: both cut at 50 ([`P1-party-long-desk.png`](../evidence/practical/P1-party-long-desk.png), [`P1-party-long-web.png`](../evidence/practical/P1-party-long-web.png)) = equal.
- Plan row text: "Tag Opening narration max 100 characters (TR_TAG_OPBL.cs:3492); web unlimited."

#### P1-04 [U] Daily Rate: red "a valid date (YYYY-MM-DD) is required" after typing the date, although the date is taken
- Severity: low (scares the operator; the save works)
- Scenario: Daily Rate, Vch Date box, Ctrl+A, type `15122026` (or `01/04/2026`), Enter; gold 62000, silver 75000, Save.
- Desktop: no message; date 15/12/2023 taken, focus Gold Rate ([`P1-rate-w1-desk.png`](../evidence/practical/P1-rate-w1-desk.png)).
- Web: focus Gold Rate, date shows 15/12/2026, but the red banner `a valid date (YYYY-MM-DD) is required` (English API text) stays until Save; RATE_MAST saved on 15/12/2026 ([`P1-rate-w1-web.png`](../evidence/practical/P1-rate-w1-web.png)). Seen as admin and as P1USER.
- Grid figures equal on both: 916/GO 57040, FGL 62000, C5x 667 / 687 / PrRate 675, FSL 750, SL 600.
- Plan row text: "Daily Rate: typing the date then Enter shows the API error 'a valid date (YYYY-MM-DD) is required' while the date is valid."

#### P1-05 [B] User Create: a login of type User gets "You Have No Rights....." on the web; the desktop gives it the form
- Severity: medium (rights)
- Scenario: as admin, User Create: P1USER, password, type User, Save ("User Are Created." on both). Log in to the web as P1USER, open Company > User Create.
- Desktop (source, the desktop login was not possible: it needs a restart, forbidden in the lab): the new user gets 185 USER_SET rows, all `FRM_VIEW/EDIT/DELETE/PRINT = Y`, LC_CODE 00 (NextMain, SQL); a menu opens when its USER_SET row has FRM_VIEW Y (MDI_FORM.cs:6965-6980) and MS_USER takes Edit/Delete/Print from the same row (MS_USER.cs:1327-1342). LOGIN_CATG `U` is only checked for "Admin Setting" (MDI_FORM.cs:7440, not a Lite menu). So P1USER opens User Create on the desktop.
- Web: USER_SET for P1USER: 488 rows all Y, yet `/admin/users` answers 403 and the page shows `You Have No Rights.....` ([`P1-user-admin_users-web.png`](../evidence/practical/P1-user-admin_users-web.png)). Everything else as User worked: 48 menus, party save/edit/delete, print, Company, Books, Data Refresh, Backup screens open, a back-dated Daily Rate saved.
- Needed: decide; if the desktop rule is kept, User Create follows the user's USER_SET rights, not the user type.
- Plan row text: "User Create refused to a User-type login on the web although its rights are Y; desktop opens it (MDI_FORM.cs:6965-6980)."

#### P1-06 [G] Tag photo: the web refuses a 6 MB camera picture
- Severity: low-medium (phone/camera photos are often 4-8 MB)
- Scenario (Mac request, invented picture `evidence\practical\P1-tagphoto-src.jpg`, 4000x3000, 6,093,719 bytes): Tag Opening tag ORG100058, Select photo.
- Web: `Select a JPEG or PNG image up to 4 MB.`, nothing stored ([`P1-tag-photo-web.png`](../evidence/practical/P1-tag-photo-web.png)); a 4,143,086-byte JPEG (`P1-tagphoto-3mb.jpg`) was accepted, TAG_IMAGE_DATA row for ORG100058, saved in about 2 s.
- Desktop: not tried: the desktop photo path needs the NextImage database, missing on this laptop (LAB.md note, D1/D7) - LAB-SETUP for the desktop side.
- Plan row text: "Tag photo upload limit 4 MB on the web; camera-size pictures refused (desktop has no size rule in TR_TAG_OPBL; resize or raise the limit)."

#### P1-07 [B] Item master: Gr Code typeahead takes the first "contains" match, so typing a group name picks the wrong group
- Severity: medium (wrong group = wrong touch, trade type and rates for the item)
- Scenario: Item master new: Pr Code Enter (help) `ORN` Enter -> OR; Gr Code: type `GOLD ORN`, Enter.
- Desktop: Gr Code is read-only (NextDm MS_ITEM.cs:2139); Enter opens the group help, typing `GOLD ORN` leaves **only GOLD ORNAMENTS (GO)** (prefix search), Enter takes GO; item code ORGO, name ORNAMENTS GO ([`P1-item-grhelp-desk.png`](../evidence/practical/P1-item-grhelp-desk.png), [`P1-item-w5-desk.png`](../evidence/practical/P1-item-w5-desk.png)).
- Web: Gr Code is a typeahead showing `916 - 916 GOLD ORNA` first and `GO - GOLD ORNAMENTS` second; Enter takes **916** (item OR916 saved before I noticed; deleted again through the screen) ([`P1-item-grhelp-web.png`](../evidence/practical/P1-item-grhelp-web.png)). Typing `GO` takes GO.
- Needed: the group help as on the desktop (opens on Enter, name search from the start of the name), or at least prefix matches first.
- Plan row text: "Item Gr Code typeahead matches anywhere in the name; Enter picks 916 for 'GOLD ORN' (desktop help: prefix, GO)."

### Notes (lab setup, data, timings, recorded items still seen)

- **LAB-SETUP (suspected)**: desktop Party Print -> `The type initializer for 'CrystalDecisions.CrystalReports.Engine.ReportDocument' threw an exception` (Continue) ([`P1-party-print-desk.png`](../evidence/practical/P1-party-print-desk.png)); Tag Opening Print Menu > View opened no visible preview (an invisible `Afx` window appeared) ([`P1-tag-view-desk.png`](../evidence/practical/P1-tag-view-desk.png)). Desktop tag photo not tried (NextImage missing).
- Desktop login as a second user needs the Login Form at program start: not done (no restart). Step 12 is from the source on the desktop side.
- Still reproduces, recorded: desktop Tax master drops a Tax % typed on the last grid row (row 1 SGST 1.5 shows 0.000; TAX_MAST saved only SR 0; `MS_TAX.cs:1283` `Strings.Format` of the text) ([`P1-tax-g2-desk.png`](../evidence/practical/P1-tax-g2-desk.png)); web saves SR 1 SGST 1.5 ([`P1-tax-g2-web.png`](../evidence/practical/P1-tax-g2-web.png)).
- Data differences, not code: web company 01 has CO_STATE null, so the new party's State is blank (desktop Gujarat from MCo_State, MS_ACCT.cs:6204); web item Unit defaults blank because blank UNIT_NAME items exist and the list is the sorted distinct UNIT_NAME (desktop MS_ITEM.cs:3634-3647, same rule); web Tag Opening book is `TOP`/VCH_TYPE `TAGOP` and tags `ORG1000nn`, desktop book `000`/`OPSTK` and `ORG000nn` (different book lists in the two companies); web has no salary account, so the employee got BANKCHRG (help keeps the old list when the search finds nothing, as the desktop MS_HELP.cs:1720-1726).
- Desktop quirks seen (not for the web): Party GST combo shows `LocalLocal` after save; Tag Opening weekday label stays `Saturday` after the date is changed to 15/12/2023; Esc in a master closes the form without asking (web Esc also leaves the page); after a HuId typed in the Tag Opening grid, Enter jumps to the HuId2 box below (web goes to Pcs; HuId2..4 boxes are recorded "not built"); Tag Opening save shows the Print Menu with no "Data Are Saved." (web: banner `Saved - voucher #16 - 3 tag(s)`).
- Seen once on the web, not confirmed: Esc in the stone ItCode F1 help with text typed did not close the help (the employee help closed on Esc).
- Books both sides: the ledger list totals are unequal on both apps before and after (lab data); day P1 added the same on both: Dr 25,000 / Cr 10,000 money, Dr 17.595 / Cr 2.500 gold (party openings have no contra on Lite, desktop opening list `Dr 25,000 / Cr 12,500`).
- Timings (web, after login): page open to network idle 0.65-0.79 s (Ledger, Party, Tag Opening, Stock, Tag Stock); ledger list rows 0.15 s; party search by name 0.01 s after typing; saves 0.05-0.06 s to the message; item tab of Stock Report 0.06 s; tag voucher Load 1.6 s; photo 2.5 s. Desktop forms opened within the 2-3 s pause of my script (not measured finer). No web wait over 1 s except Load and photo.

### Data created

Desktop (Next23 / NextMain): parties 000218 P1 RAMESH (20, 9800000101), 000219 P1 SONI SUPPLIERS (05), 000220 P1 WHOLESALE TRADERS (20), 000221 P1 SHREE MAHALAXMI JEWELLERS AND ORNAMENTS TRADING; (P1 DELME 000221 created and deleted earlier, code reused); employee 006 P1 SURESH (acct 00065); tax P1 "P1 GST 3%" (header only); item P1GLD; party openings 000218 25,000 Dr + 5.250 g Dr, 000219 10,000 Cr + 2.5 g Cr, 000220 12.345 g Dr; item opening P1GLD 2 pcs 20.5/20 g; Tag Opening 000/00009 tags ORG00024 (HUID P1HU01, HM_ID2 10.25 by the Enter jump), ORG00025 (stone SN 0.5 g 1500), ORG00026; RATE_MAST 15/12/2023 (gold 62000, silver 75000); login P1USER type User.
Web (tenant default, 01): parties 100235-100238 (same names; P1 DELME and P1 USERTEST created and deleted, code 100238 reused); employee 006 P1 SURESH (acct BANKCHRG); tax P1 (SR 0 + SR 1 SGST 1.5); item P1GLD (OR916 created by a wrong group pick and deleted); same openings; Tag Opening TOP/00016 tags ORG100058 (HUID P1HU01, photo 4.1 MB), ORG100059 (stone SN), ORG100060; RATE_MAST 15/12/2026 and 01/04/2026 (61000/74000, saved as P1USER); login P1USER type User (its password stays on the lab laptop, not published).

### Coverage

Party, Employee, Tax, Item, Party Opening, Item Opening, Tag Opening, Daily Rate, User Create: open, Enter walk, helps, typing, mistakes (blank save, duplicate name), save, reopen, delete (party), print (party; desktop LAB-SETUP) on both. Not done: F1/Ctrl+D key matrix on every box, page 2 of prints, edit/delete after dependants (no vouchers exist yet: P2+), desktop step 12 (login), desktop photo.

## Lane P2

## P2: practical test, shop day P2 "Buying" (Win(2), lane P2, 26 Dec 2026)

Desktop: NextDm Lite (`HDD_MAST.REF_NO = 'L'`), company 01, 2023-24 (DB Next23), dates 16/12/2023. Web: http://127.0.0.1:4001, main **4a69233f**,
company 01, location 01, 2026-27, dates 16/12/2026. Walk per `orchestration/PRACTICAL-TEST.md` section 2; day P2 continues from P1 (party P1 SONI SUPPLIERS
desktop 000219 / web 100236, item P1GLD, employee 006 P1 SURESH). Screens `evidence\practical\P2-*-desk.png` / `-web.png` (desktop shots only with
DataCare in front, helpers `lanes\P2\d.py` + `st.py`; web Playwright 1366x768, one browser, closed after each run: `lanes\P2\pur.mjs`, `photo.mjs`,
`ote.mjs`, `tp.mjs`, `prt.mjs`, `cp.mjs`, `rep.mjs`, `gst.mjs`, `cb.mjs`). Lite source cited as `NextDm <FILE>.cs:<line>` =
`unified/src/csharp_nextdm/DataCareNext/`. SQL read-only; `lanes\P2\dump.py` dumps every row of one voucher (dumps kept as
`evidence\practical\P2-<menu>-rows-desk.txt` / `-web.txt`). Desktop locks 12:47-13:16, 13:29-13:46, 13:59-14:06, 14:10-14:16, 14:19-14:27 (LANE=P2),
each released; desktop left on the main window, company 01 2023-24. **Cash Payment / Bank Payment results are on the pre-#575 build** (lead, 26 Dec):
P3/P4 repeat them on the new main.

### URGENT (money, stock or tax wrong)

1. **P2-02 (tax report)**: Gst Report > Print Gstr 2, the same purchase: web **Total 4,58,702.00**, desktop **459902.00** (Value of Goods 446507,
   CGST / SGST 6697.61 equal on both). Cause: `TAX_DATA` row SR_NO 1 `TOT_AMT` web 458,702 (= TOT_AMT − PR_DATA.OTH_AMT 1,200, the stone amount),
   desktop 459,902. Every web purchase with a stone (Oth Amt) shows a lower invoice total in GSTR 2.
2. **P2-03 (stock column)**: a purchase tag with a 0.4 g stone: `BAR_DETL.KR_NET_WT` / `MAIN_STOCK.KR_NWT` web **12.500** (gross), desktop **12.100**
   (gross − stone weight). Stock Report and Tag Stock figures are equal (they read net weight); only the karigar net weight column differs.

Everything else of day P2 moved the same on both apps: supplier, purchase, tax, cash and bank ledgers, Stock Report (P1GLD Op 2/20.000, Pr 12/95.323,
In 2/14.550, Out 4/29.150, Cl 12/100.723 on both), Tag Stock (7 tags, 8 pcs, 58.123 / 57.723 on both), Cash Bank (payment 1,84,117 Cr on both).

### Results sheet (section 4 lines, commit 4a69233f, day P2)

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Transaction | Purchase | stock in, tags made, supplier balance, input tax | 041/00012 (web 041/00027) | DIFF P2-04, P2-05, P2-06, P2-07 (Enter path, stone grid, blank tag row, card account); money, fine, weights, tags, HUID, stone rows, AC_DATA, ROJ_MEL_DATA equal | reopen PASS on both (desktop `<`, web Voucher No + Enter); desktop print View: no visible preview (LAB-SETUP suspected); web print not tried; edit after dependants / delete not exercised (P6); desktop crash on a long narration P2-01 | P2 (DIFF P2-02 tax report, P2-03 KR_NET_WT) |
| Transaction | Purchase Rtn | stock out, supplier balance, tax taken back | 048/00006 (web PRT/00011) | PASS (Enter order Vch No > Date > Ref > Party > TagNo, tag pick fills labour 450 and counter, no original voucher needed on both; weight changed 5.000 → 4.800 keeps ItAmt 28,830 and recalculates labour 1,920 on both) | desktop print View `0x800A5023` (LAB-SETUP, known); web: the only gold return book PRT is a T book, GST 3% preset, TAX FREE picked to match the desktop's F book 048 (data, not code) | P2 PASS |
| Other | Only Tag Entry | loose stock goes down, tag stock goes up by the same weight | 015/00004 (web TGN/00009) | PASS rows (loose −2/14.550, tags +8.150 / +6.400, HUID, labour 400); still P1-03 (narration 100 on desktop, 121 kept on web); HuWt / HuId2 stops not on the web (recorded "not built", P1 note) | Item Wt shown 14 / 116.223 / 115.323 on both before entry | P2 PASS |
| Other | Tag Print | the label shows the figures of the tag; the number of labels asked for | 041/00012 tags | PASS (book + voucher loads the same 3 tags with Pcs, GrWt, NetWt, LbrRate, LbrAmt, OthAmt) | desktop View opens no visible preview (LAB-SETUP suspected, as P1); web preview `Print 3 label(s)` with G/N weights, LP 450, stone SN/1200, barcode text | P2 |
| Transaction | Cash Payment | supplier or expense, cash falls | 002/00003 (web PAY/00003) | pre-#575 build: rows equal (CASH_DATA, AC_DATA keys 105/106, ROJ_MEL_DATA); web single-line form vs desktop grid (#575) | desktop print not opened | P2 PASS (pre-#575) |
| Transaction | Bank Payment | bank falls; cheque number and date | 010/00005 (web BKP/00009) | pre-#575 build: PASS, same Enter order (party > narration > Bank Name > Chq Ac Name (payee filled) > Chq No > Clearing date > Amount > Charges > Kasar); CHQ_NO, BANK_NAME, CHQ_PRINT_NAME, CLR_DATE equal | — | P2 PASS (pre-#575) |
| Report | Ledger Report | every voucher of the day, running balance, drill to the voucher and back | P1 SONI SUPPLIERS | PASS (Op 10,000 Cr; 4,59,902 Cr; 91,667 Dr; 1,84,117 Dr; 1,84,118 Dr; closing 10,000 Cr / 2.500 g Cr on both) | purchase, tax, cash, bank ledgers screened on the desktop; rows equal by SQL | P2 |
| Report | Stock Report | opening + in - out = closing for each item touched | P1GLD | PASS (figures above, identical) | — | P2 |
| Report | Tag Stock | exactly the tags that lie in the tray | P1GLD | PASS (returned tag gone on both) | — | P2 |
| Report | Cash Bank | closing cash equals the money counted in the drawer | 16/12 | PASS for the day's row (opening balances differ: other data) | — | P2 |
| Report | Gst Report | taxable value and tax per rate; equals the bills; export opens | Gstr 2, party 000219 | DIFF P2-02 (Total column) | desktop Crystal preview opened for Gstr 2; web Print Gstr 2 downloads a PDF (`P2-rep-gstr2-web.pdf`); web State Code blank (party/company state blank in web data, P1 data note) | P2 |
| Master | Tag Opening (photo) | the tag prints, shows in Tag Stock | web tag ORG100061 | 3.6 MB invented JPEG accepted on the web (POST /api/stock/tag-image 200) | desktop photo not tried: NextImage database missing (LAB-SETUP, P1) | P2 |

### Findings

#### P2-02 [B] Gst Report / Purchase: TAX_DATA row 1 TOT_AMT is reduced by the stone amount on the web, so GSTR 2 shows a lower Total
- Severity: medium (tax report figure; taxable value and tax are right)
- Scenario: Purchase 041, party P1 SONI SUPPLIERS, line 1 P1GLD 4 pcs 30 g, Oth Wt 0.4, touch 92, west 1, rate 6200, L G 450, line stone SN 1 pc 0.4 g @ 3000 (Oth Amt 1,200); line 2 loose P1GLD (WthStk Y) 5 pcs 42.35 g, rate 6200, L 400. Net 4,46,507, GST 3% 13,395.21, Total 4,59,902. Then Gst Report, party code 000219 / 100236, Gstr 2 (desktop button) / Print Gstr 2 (web).
- Desktop: `TAX_DATA` 041/00012 SR 1 SGST and SR 2 CGST both `TOT_AMT 459902`; GSTR 2 print Total **459902.00** ([`P2-rep-gstr2-desk.png`](../evidence/practical/P2-rep-gstr2-desk.png)). PR_DATA.OTH_AMT is 1200 on the desktop too.
- Web: `TAX_DATA` 041/00027 SR 1 `TOT_AMT 458702.00`, SR 2 `459902.00`; GSTR 2 Total **4,58,702.00**, Grand Total 4,58,702.00 (`P2-rep-gstr2-web.pdf`).
- Source: both sources write row 1 as `A.TOT_AMT-(A.OTH_AMT+A.OTH_TAX_AMT+A.HM_AMT+A.HM_TAX_AMT)` (NextDm `Ac_Tax.cs:122`, Jun 2026 `Ac_Tax.cs:122`), the web follows it (#540); the running Lite desktop (NextDm Jul 2025) wrote TOT_AMT without the subtraction, and B269 saw the same on the real R24 data. Both desktop builds therefore disagree with the source line.
- Plan row text: "Purchase with a stone/Oth Amt: TAX_DATA row 1 TOT_AMT = TOT − OTH_AMT on the web (Ac_Tax.cs:122) but TOT on the Lite desktop (lab 041/00012 and R24, B269); GSTR 2 Total 4,58,702 vs 459,902. Decide which build the web copies."

#### P2-03 [B] Purchase tag grid: KR_NET_WT ignores the tag's stone weight
- Severity: medium (karigar net weight on BAR_DETL / MAIN_STOCK; read when the tag is later sold or issued)
- Scenario: Purchase tag row 1 P1GLD GrWt 12.5, stone grid SN 1 pc KrWt 0.4 @ 3000, LsWt 0.4 (NetWt 12.1), save.
- Desktop: `BAR_DETL` ORG00027 `KR_NET_WT 12.1`, `KR_FINE 12.1`; `MAIN_STOCK` `KR_NWT 12.1` (`P2-pur-rows-desk.txt`). NextDm `TR_PURC.cs:12965` writes tag grid column 15 = GrWt − KrOthWt.
- Web: ORG100061 `KR_NET_WT 12.500`, `KR_OTH_WT 0`, `KR_FINE 12.100`; `MAIN_STOCK.KR_NWT 12.5` (`P2-pur-rows-web.txt`). `web/apps/api/src/modules/purchase/purchaseTagGrid.ts:285` `KR_NET_WT: grossWt` with KR_OTH_WT 0 (the stone KrWt is not subtracted).
- Plan row text: "Purchase tag with stones: KR_NET_WT = gross (12.5) on the web; desktop gross − stone KrWt (12.1), TR_PURC.cs:12965 col 15. Sales twin: B257."

#### P2-04 [U] Purchase item line: the stone grid does not open after Gross, and its Enter path has 11 columns the desktop Lite grid does not show
- Severity: low-medium (operator speed on every stone line)
- Desktop: Enter on GrWt opens the line stone grid (NextDm `TR_PURC.cs:6692-6709`, col 12 → PnlPrIdtl); its Enter order is ItCode, (ItName), Pcs, Weight, Con%, P/W, Rate, ItAmt, NetAmt; a blank ItCode Enter returns to Oth Wt ([`P2-pur-st1-desk.png`](../evidence/practical/P2-pur-st1-desk.png), [`P2-pur-st2-desk.png`](../evidence/practical/P2-pur-st2-desk.png)).
- Web: Enter on Gross goes to Oth Wt; the stone panel is reached only by clicking; its Enter order is ItCode, DmCode, DmName, DmColor, DmSize, DmOrigin, DmRemark, DmSfNo, Pcs, PcsWt, Weight, Con%, P/W, Rate, ItAmt, LbrRate, LbrAmt, NetAmt, ConWt ([`P2-pur-st-web.png`](../evidence/practical/P2-pur-st-web.png)). The tag stone grid is right on both (opens on tag GrWt Enter: ItCode, Pcs, KrWt, KrLs%, Weight, Con%, P/W, Rate, ItAmt, KrAmt/PAmt, NetAmt).
- Stone figures saved equal (PR_IDTL SN 1 / 0.4 / 3000 / 1200 on both).
- Plan row text: "Purchase item line: Gross Enter must open the line stone grid (TR_PURC.cs:6692-6709); the Lite stone grid Enter path is ItCode, Pcs, Weight, Con%, P/W, Rate, ItAmt, NetAmt (web adds Dm*/PcsWt/LbrRate/LbrAmt/ConWt stops)."

#### P2-05 [U] Purchase item line: Enter order differs (Tag stop, Fine after the labour)
- Severity: low
- Desktop: ItCode > ItName > WthStk > Pcs > GrWt > (stone grid) > OthWt > NetWt > Touch > West% > Fine > NetFine > Rate > ItAmt > Ltype > LRate > LAmt > OthAmt > TotAmt > Com% > ComAmt > … > next row; Esc goes to the tag grid (`TR_PURC.cs:13498-13513`). A typed ItAmt is kept and the Rate is worked back (ItAmt 400 → Rate 10.16, [`P2-pur-r2-itamt-typed-desk.png`](../evidence/practical/P2-pur-r2-itamt-typed-desk.png)).
- Web: Item > Item Name > **Tag** > WthStk > Pcs > Gross > Oth Wt > Net Wt > Touch% > West % > Rate > L Type > L Rate > L Amt > Oth Amt > Fine Wt > Metal Amt > Tot Amt > Line Tax % > next row ([`P2-pur-r1-web.png`](../evidence/practical/P2-pur-r1-web.png)). Typed-ItAmt back-calculation not tried on the web.
- Plan row text: "Purchase item row Enter order: web has a Tag stop after Item Name and puts Fine/Metal Amt after the labour; desktop order per TR_PURC grid (Fine, NetFine, Rate, ItAmt before Ltype)."

#### P2-06 [U] Purchase tag grid: a blank last row keeps a tag number and copied figures, and Total Pcs counts it
- Severity: low
- Scenario: three tags (12.5 / 9.8 / 7.7 g, the third with Pcs 2 = a pair of earrings under one tag), Enter past the last cell, Esc.
- Desktop: no fourth row after Esc; Total 4 pcs, 30.000 / 0.400 / 29.600 ([`P2-pur-re3-desk.png`](../evidence/practical/P2-pur-re3-desk.png)).
- Web: row 4 stays with P1GLD, counter 001, **Pcs 2** (copied), LType G, LbrRate 450 and tag number ORG100064 shown; Total **6** pcs ([`P2-pur-before-save-web.png`](../evidence/practical/P2-pur-before-save-web.png)). Not saved (3 BAR_DETL rows); ORG100064 was then given to the next Only Tag Entry. Also: tag row 1 LType blank during entry on the web (desktop G); saved G.
- Two pieces under one tag number (Mac #571): saved as ITM_PCS 2 on one tag on both; Tag Stock shows 8 pcs for 7 tags on both = equal.
- Plan row text: "Purchase tag grid: the trailing blank row copies Pcs and shows a tag number; Total Pcs counts it (6 vs 4)."

#### P2-07 [U] Purchase: Card Amt then Enter skips the Card A/c box (Mac #571 "card amount without a card account")
- Severity: low (not saved; posting with a blank card account not tested on the day)
- Desktop: Card Amt 1000 Enter → the Card A/c cell in the same row (an Enter on it blank moves on, no help, no message) ([`P2-pur-card1-desk.png`](../evidence/practical/P2-pur-card1-desk.png), [`P2-pur-card2-desk.png`](../evidence/practical/P2-pur-card2-desk.png)); amount set back to 0 before save.
- Web: Card Amt 1000 Enter → UPI Amt; Card A/c ("search accou…") is off the Enter path; no message ([`P2-pur-card-web.png`](../evidence/practical/P2-pur-card-web.png)). Cleared before save.
- Plan row text: "Purchase settlement: Enter after a Card Amt goes to UPI; desktop goes to the Card A/c box. What a save with card amount and no account posts is still to be compared (sales twin B228)."

#### P2-01 [U] Purchase: the desktop narration box takes 230 characters but a narration over 100 characters crashes the save when the voucher has tags (desktop behaviour, record only)
- Severity: low for the web (do not copy the crash); data-loss on the desktop
- Desktop: narration of 203 characters, Save → `Unhandled exception has occurred in your application ... String or binary data would be truncated. The statement has been terminated.` ([`P2-pur-save1-desk.png`](../evidence/practical/P2-pur-save1-desk.png)); PR_DATA / PR_DETL / PR_IDTL stayed committed with no tags, ledger, day book or GST rows, Save disabled. `tVchDesc.MaxLength = 230` (NextDm `TR_PURC.cs:4508`), the text is copied into `BAR_DATA.VCH_DESC` (`:12912`), varchar(100) in Next23.
- Web: 215 characters kept in PR_DATA.VCH_DESC and BAR_DATA.VCH_DESC (`P2-pur-rows-web.txt`).
- LAB-SETUP: not excluded (the width is this database's; check BAR_DATA.VCH_DESC in a real customer database). P1-03 (Tag Opening box 100) is related.
- Plan row text: "Purchase narration over 100 characters with tags: desktop crashes (BAR_DATA.VCH_DESC varchar(100), TR_PURC.cs:4508/:12912); web keeps 215. Decide the web cap (100 on BAR_DATA or on the box)."

### Notes (lab setup, lab incidents, timings, equal results worth keeping)

- 13:01 desktop Purchase save with the 203-character narration: see P2-01. Recovered by Cancel, `<` to 00012, re-entering the three tags and a
  99-character narration, Save 13:13. SQL during the error box: no open transaction or lock (`sys.dm_tran_*`).
- 13:33 lab incident (my keystrokes): in Only Tag Entry, Enter in Vch Desc moves the focus to the Save button; my narration was then typed onto the button
  and its letters acted as button mnemonics on the form. Seen: `Unhandled exception ... HRESULT: 0x800A5041` (Crystal print, LAB-SETUP suspected) and
  `You Cant Save Entry Because Voucher Date Not Grater Then Closing Date... Please Change Date...` ([`P2-ote-msg1-desk.png`](../evidence/practical/P2-ote-msg1-desk.png)); nothing saved or deleted
  (BAR_DATA / BAR_DETL / DELETE_DATA checked), no printer job seen. Re-entered and saved 13:43. Enter after Employee on Cash/Bank also lands on Save.
- LAB-SETUP (suspected): Purchase and Tag Print View → invisible `Afx` viewer window, no preview; Purchase Rtn View → `Error Found: Exception from
  HRESULT: 0x800A5023 Click Ok to Exit.` ([`P2-prt-view-desk.png`](../evidence/practical/P2-prt-view-desk.png)). The Gst Report Gstr 2 Crystal preview did open.
- Mac #571 "changing the weight on a returned line keeps the labour": on both apps the labour is recalculated (5.000 → 4.800 g: 2,000 → 1,920) and the
  metal amount is kept (ItAmt 28,830, not 27,677), because ItAmt is recalculated only when the Rate changes (NextDm `TR_KR_ISU.cs:3943-3961`; labour
  `:3962-3975`). Equal, desktop rule copied ([`P2-prt-r2d-desk.png`](../evidence/practical/P2-prt-r2d-desk.png), [`P2-prt-l2b-web.png`](../evidence/practical/P2-prt-l2b-web.png)).
- Purchase Rtn: both apps show the closing balance with the return **added** to the supplier's credit (desktop 5,61,569 Cr, web 5,64,319 Cr incl. the
  then-preset tax) while the ledger correctly debits the supplier (3,78,235 Cr). Same on both, not filed.
- Purchase: the supplier is credited 4,59,902 and debited 4,46,507 + 13,395.21 = 4,59,902.21 on both apps (Rof 0): the voucher's two sides differ by
  0.21 on both. Day P2's other vouchers balance.
- Desktop Only Tag Entry accepted `8.15` in Pcs (became 8) and a 400 g tag against 27.8 g of loose stock without a message at entry (corrected before
  save, [`P2-ote-overweight-desk.png`](../evidence/practical/P2-ote-overweight-desk.png)); not tried on the web.
- Still reproduces: P1-03 (Only Tag Entry narration: desktop stops at 100, web kept 121); B259 (purchase day book LEDR_KEY tax/party rows desktop 03/08,
  web 06/13; amounts equal); web BAR_DATA.OP_STK 'Y' on the Only Tag Entry voucher (desktop blank), no effect seen on Stock Report.
- Data, not code: the web company has no gold non-tax return book (desktop 048 F); its PRT book is T, so the web return presets GST 3% (2,750.01) until
  TAX FREE is picked. Web GSTR 2 State Code blank (company/party state blank in web data, P1 note).
- Timings. Web (after login): page open to network idle 1.0-1.5 s (Purchase 1.47, Only Tag Entry 1.35-1.42, Purchase Rtn 1.34, Payment 1.27, Ledger
  1.02) = **over 1 s**; supplier search by code 0.85-0.92 s from typing to the picked list; saves 0.11-0.26 s server answer (Purchase 0.3 s);
  voucher reload 0.02 s; tag photo 3.6 MB upload under 1 s; label preview 0.15 s; Stock Report item 0.05 s; Tag Stock 0.04 s; Cash Bank 0.03 s.
  Desktop: party help filters as typed (no wait seen), Save click to Print Menu about 0.8 s, forms open within the 3 s pause of my script (not measured finer).
- Not done: walk step 9 (edit / delete after dependants: P6), step 10 page 2 of a long bill, step 12 desktop login as a User (needs a restart), web
  purchase print, Purchase Rpt.

### Data created

Desktop (Next23): Purchase **041/00012** (Ref SS/INV/2023-24/1847; tags ORG00027 HUID P2HU01 with stone SN 0.4 g, ORG00028 P2HU02, ORG00029 P2HU03
2 pcs; loose lot 5 pcs 42.350 g); Only Tag Entry **015/00004** (ORG00030 P2HU04 8.150 g, ORG00031 P2HU05 6.400 g); TAG_PRINT_DATA scratch rows (3)
by Tag Print; Purchase Rtn **048/00006** (Ref SS/RTN/2023-24/0211: ORG00028 + loose 4.800 g, 91,667); Cash Payment **002/00003** (1,84,117); Bank
Payment **010/00005** (cheque 004517, 1,84,118).
Web (tenant default, 01): Purchase **041/00027** (tags ORG100061 with photo 3.6 MB, ORG100062, ORG100063); Only Tag Entry **TGN/00009** (ORG100064,
ORG100065); Purchase Rtn **PRT/00011** (ORG100062 + loose 4.800 g, TAX FREE, 91,667); Payment **PAY/00003** (1,84,117); Bank Payment **BKP/00009**
(cheque 004517, 1,84,118). Invented photo `evidence\practical\P2-tagphoto.jpg` (3,608,282 bytes, generated noise and circles).

### Coverage

Purchase (open, Enter walk header/line/stone/tag grids, helps for party/employee/counter, typed-over ItAmt, card corner case, save, reopen), Only Tag
Entry (walk, over-weight corner case, save), Tag Print (load by book/voucher, preview), Purchase Rtn (walk, tag pick, loose line, weight change, save),
Cash Payment and Bank Payment (walk, save; pre-#575), reports after the day: Ledger (supplier; purchase, tax, cash, bank on the desktop), Stock Report,
Tag Stock, Cash Bank, Gst Report Gstr 2; two sides of each voucher by SQL. Not covered: F1/Ctrl+D matrix per box, edit/delete, page 2 of prints,
User-type login, Purchase Rpt.

## Lane P3

## P3: practical test, shop day P3 "A busy counter" + Mac checks for main 46937215 (Win(2), lane P3, 26 Dec 2026)

Desktop: NextDm Lite (Jul 2025 build), company 01, 2023-24 (DB Next23), dates 17/12/2023. Web: http://127.0.0.1:4001, main **46937215**, company 01,
2026-27, dates 17/12/2026. Continues from P1/P2 (parties, item P1GLD, tags, P1USER). Helpers `lanes\P3\`. Screens `evidence\practical\P3-*-desk.png` /
`-web.png`. Desktop locks 16:36-17:02, 17:22-17:42, 17:55-17:58 (LANE=P3), each released; desktop left on company 01 2023-24 main window. Web bills were first entered on 46937215 ("pre-C8"), deleted through the screen and entered again on **045cdead** (C8 #586); Purchase / Purchase Rtn / Sales Return web side on **9927debf** (#587). Helpers `lanes\P3\` (`d.py`, `st.py` guarded desktop; `sale.mjs`, `og.mjs`, `prt.mjs`, `del.mjs`, `cr.mjs`, `pur3.mjs`, `prt3.mjs`, `srt.mjs`, `lookup.mjs` web; `dump.py` + `cmp.py` rows). Row dumps `evidence\practical\P3-<b>-rows-desk.txt` / `-web.txt`.

### B281 case 2 (lead/Mac #587)

Desktop purchase 041/00013 (17/12/2023, P1 SONI SUPPLIERS), tag ORG00033: GrWt 5.500 and LsWt 0.500 typed by hand, no stone, walked with Enter to the end of the row. BAR_DETL:
**ITM_GWT 5.5, ITM_OTH_WT 0.5, ITM_NWT 5.0, KR_OTH_WT 0, KR_NET_WT 5.0, KR_FINE 5.0** (tag LBR_AMT 2475 = 450 x gross 5.5). Web (9927debf, with #587), purchase 041/00028, tag ORG100067, same keys: **5.500, 0.500, 5.000, 0, 5.000, 5.000** (LBR_AMT 2475) = equal to the desktop. Tag 1 (HuId P3HU01 4.25 + HuId2 P3HU02 4.25, F1 in GrWt -> 8.5 on both apps): ORG00032 / ORG100066 HM_ID_WT 4.25, HM_ID2_WT 4.25, GWT=NWT=KR_NET_WT=KR_FINE 8.5 on both.

### URGENT (money, stock or tax wrong)

None new on day P3's six bills: every ledger account, day-book total, GST row, stock weight and bill-outstanding figure moved the same on both apps (desktop 026/00017-00021 + 032/00002 + URD 043/00004; web SL/00026-00030 + 032/00002 + URD 043/00008, all re-entered on main 045cdead after C8; the first web copies on 46937215 are "pre-C8", deleted through the screen and entered again).
Weight columns that differ (KR only, not stock): see P3-04 (still B257 twin of P2-03) and P3-05; none touches Stock Report / Tag Stock figures.

### Results sheet (section 4 lines, day P3; Sales on 045cdead, Purchase/returns on 9927debf, Cash on 9927debf)

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Transaction | Sales | stock out, all tenders, old gold, order advance, balance due, print | 026/00017-00021, 032/00002 (web SL/00026-00030, 032/00002) | DIFF P3-01 (rate not filled without a Daily Rate on the bill date), P3-02 (address question default), P3-03 (Total Pcs counts blank row), P3-06 (UPI Type picked); Enter order of header, tag row, stone grid, totals panel (Esc -> Disc, Tax, Cheque, Card -> account help, Ord, Old Gold, Old Silver, Scheme, Upi/Cash, Cash Paid, Kasar -> Employee) equal; card help lists the same two accounts; IGST, walk-in name, credit + CrDays, discount, kasar, card+UPI, two tags with stones all post equal (SL_DATA, SL_DETL, AC_DATA, TAX_DATA, BILL_OS_DATA, ROJ_MEL_DATA, MAIN_STOCK) | web print View PASS for all six (A4 GST invoice, IGST block, discount, card, old gold, kasar lines); desktop View `0x800A5023` (LAB-SETUP, known); web delete through the screen PASS (linked URD 043 removed with the bill) | P3 PASS on money/stock/tax |
| Transaction | Sales (old gold) | linked URD purchase 043 | 043/00004 (web 043/00008) | PASS figures (5.120 g, touch 88, fine 4.506, 27,712; OLD_GL_AMT 27712 / OLD_GL 5.12 on both; no MAIN_STOCK row on both, B240); DIFF P3-07 (web day book account OLDGOLD vs ledger PURCHASE) | desktop URD form opens on today's date 26/12/2026 (web uses the bill date: better, not to copy) | P3 |
| Transaction | Sales Return | piece back in stock, refund or balance, tax taken back | Credit Note 346/00008 (web 346/00002) | PASS: same question `All Sales Tag In This Voucher Import?`, same `This Row Record will Removed permantley ?`, one line of two kept, LType K LRate 450000 -> LAmt 5,445 (12.1 g net), Net 75,663, IGST 2,269.89, total 77,933 on both; AC_DATA, TAX_DATA, MAIN_STOCK, ROJ_MEL equal; P3-11 (remove recalculates at once on web) | Import No: desktop TagNo refuses a sold tag (help of in-stock tags, TR_SALE_RTN.cs:8477 HAVING > 0) | P3 |
| Transaction | Purchase | stock in, tags made, supplier balance, input tax | 041/00013 (web 041/00028) | PASS rows: PR_DETL, AC_DATA, ROJ_MEL, TAX_DATA (both GST rows TOT_AMT 83,609 = B280 fixed) equal; HuId 1/2 with weights and F1 in GrWt (= 8.5, the HUID weight sum) equal; B281 case 2 equal; P3-13 (tag row 2 TagNo stop), still P2-06 (trailing tag row counted: Total Pcs 3) and blank LType on tag row 1 | F1 in LotNo: no LotNo column in the Lite purchase grids on either app (not testable) | P3 |
| Transaction | Purchase Rtn | stock out, supplier balance, tax taken back | 048/00007 (web PRT/00012) | PASS money: tax name `GST 3%` typed in the Tax cell accepted on both, 56,525 + 1,695.75 = 58,221; PR rows, MAIN_STOCK, ledger equal; TAX_DATA desktop none / web 2 rows = book type (desktop 048 is F, web PRT is T), data | — | P3 |
| Transaction | Cash Received | customer balance falls, cash rises, receipt prints | 001/00007 (web RCT/00014) | PASS rows (CASH_DATA, AC_DATA, ROJ_MEL equal, 20,000); DIFF P3-08 (grid column order, no It Desc box), P3-09 (empty voucher); negative amount -500 accepted without a message on both; unknown employee 999 opens the employee help on both; Voucher No locked (read-only) on web, typing over it changes nothing | P1USER on web: employee blank on all four menus (no employee linked to P1USER; desktop G108 EMP_AS_USER rule, source only) | P3 |
| Transaction | Cash Payment / Bank Received / Bank Payment | — | not entered on the desktop | web screens open as the same grid form (books PAY, BKR, BKP) | not compared (time) | — |
| Report | Ledger Report / Cash Bank / Gst Report / Sales Report / Stock Report / Tag Stock | after the day | by SQL only | PASS by SQL: per-account day totals of the 13 vouchers equal (cash 2,31,301 Dr, sales gold 3,11,164 Cr, GST 9,311.61 Cr, card 20,000, bank 12,738, discount 777, kasar/round-off 784, silver sales 3,276; party balances move equal); tags in stock P1GLD equal (3 tags: 12.5/12.1, 7.7 2 pcs, 5.5/5.0); my loose rows equal (other lanes' OG rows differ: data) | report screens not opened on either app (time): Coverage | P3 |
| Master | Daily Rate | the new rate fills on Sales the same day | — | DIFF P3-01 | — | P3 |

### Findings

#### P3-01 [B] Sales: the tag / item rate stays blank on a date with no Daily Rate; the desktop takes the rates loaded in the session
- Severity: medium (an operator who does not notice saves ItAmt 0: the first web bill showed Total 5,279 instead of 65,499 before the rate was typed)
- Scenario: Daily Rate saved for 15/12 only (P1), none for 17/12 or today. Sales, date 17/12, tag ORG00024 / ORG100058 (item P1GLD, group GO 57,040 /10 g), Enter along the row; silver ORS on Estimate the same.
- Desktop: ItRate **5704.00** fills (ItAmt 58,466), silver **60.00** ([`P3-b1-tag-desk.png`](../evidence/practical/P3-b1-tag-desk.png), [`P3-b5-r1-desk.png`](../evidence/practical/P3-b5-r1-desk.png)). Source: NextDm `TR_SALE.cs:12415-12427` (tag) and `:12721-12733` (item): RATE_MAST of the bill date, else `DC_Main.RtView`, the rates loaded at company open (`MS_OPNCOMP.cs:1371-1390`, today) or of the last Daily Rate saved in the session (`MS_RATE.cs:2001-2007`); here P1's 15/12 save.
- Web (045cdead): Rate cell empty for tags and loose items ([`P3-b1-ready-web.png`](../evidence/practical/P3-b1-ready-web.png) after typing; first pass [`P3-b1-tag1-web.png`](../evidence/practical/P3-b1-tag1-web.png)); `web/apps/api/src/modules/sales/saleItemPick.ts` reads RATE_MAST only on the bill date or today (`tagScanRate`, `saleTagScan.ts:32`).
- Note: the desktop fallback depends on the session (which rate was saved last); on a normal day (rate entered for today) both fill. Partly lab state, but the money effect is real.
- Plan row text: "Sales: a bill dated a day without a Daily Rate gets no ItRate on the web; desktop falls back to the session rates RtView (TR_SALE.cs:12415-12427, :12721-12733; MS_RATE.cs:2005 sets it to the last saved Daily Rate). Decide: fall back to the latest rate on or before the bill date, or warn."

#### P3-02 [U] Sales walk-in: `Creat New Addres ?` has No as the default on the desktop, Yes on the web
- Severity: low-medium (Enter on the web creates an address entry the desktop operator never makes)
- Desktop: after typing the customer name on CASH SALES A/C, the box opens with the focus on **No** ([`P3-b1-hdr-desk.png`](../evidence/practical/P3-b1-hdr-desk.png)); Enter = No, focus to TagNo.
- Web: same text, focus on **Yes** ([`P3-b1-addrq-web.png`](../evidence/practical/P3-b1-addrq-web.png)).
- Plan row text: "Sales walk-in 'Creat New Addres ?': default button No as on the desktop (web focuses Yes)."

#### P3-03 [U] Sales grid: Total Pcs counts the blank next row (Pcs 1)
- Severity: low. Desktop Total 1 for one tag; web Total **2** with the empty row 2 showing Pcs 1 ([`P3-b1-ready-web.png`](../evidence/practical/P3-b1-ready-web.png) vs [`P3-b1-row2-desk.png`](../evidence/practical/P3-b1-row2-desk.png)); saved rows are right. Purchase twin: P2-06 (still Total 3 for two tags, [`P3-pu-tag2-web.png`](../evidence/practical/P3-pu-tag2-web.png)).
- Plan row text: "Sales/Purchase grid totals count the trailing blank row's default Pcs 1."

#### P3-04 Still reproduces B257 (sales twin of P2-03) on a tag bought before #587
- Bill b6, tag ORG00027 / ORG100061 (12.5 g, stone 0.4): SL_DETL.KR_NET_WT and MAIN_STOCK.KR_NWT desktop **12.1**, web **12.5** (lab build July 2025): the web tag itself kept KR_NET_WT 12.5 from its P2 purchase. New tags on 9927debf are right (B281 case 2 above). Stock Report figures unaffected. Old web tags keep the wrong value: Mac to decide on a repair.

#### P3-05 [B] KR_NWT on a sold tag: desktop rounds to 2 decimals (5.12), web keeps 5.123
- Severity: low (karigar weight column only). Bill b2, tag ORG00026 / ORG100060 (BAR_DETL.KR_NET_WT 5.123 on both): desktop SL_DETL.KR_NET_WT and MAIN_STOCK.KR_NWT **5.12**, web **5.123** (lab build July 2025; both figures). Not checked in the March 2026 source.
- Plan row text: "Sale of a tag: desktop writes KR_NET_WT/KR_NWT rounded to 2 decimals (5.12 for a 5.123 tag), web 5.123; check the source before copying."

#### P3-06 [U] Sales UPI row: Enter on a blank UPI Type opens a help and takes GPAY
- Severity: low (UPI_DATA.UPI_TYPE GPAY on the web, blank on the desktop for the same keys). Desktop UPI panel (F1 on the Upi/Cash row, [`P3-b2-upipnl-desk.png`](../evidence/practical/P3-b2-upipnl-desk.png)): AcCode 00075 -> Upi Bank Name -> Enter on UpiType moves on blank ([`P3-b2-upi3-desk.png`](../evidence/practical/P3-b2-upi3-desk.png)). Web: Enter on UPI Type opens `UpiType / GPAY` and Enter takes it ([`P3-b2-upirow-web.png`](../evidence/practical/P3-b2-upirow-web.png)).
- Plan row text: "Sales UPI row: a blank UPI Type Enter must move on (desktop), not open the help and pick the first type."

#### P3-07 [B] Old gold on a sale (linked URD 043): web ledger account PURCHASE, web day book account OLDGOLD; desktop both PURCHASE OLD GOLD A/C 00010
- Severity: medium (ledger and day book of the web disagree on which account holds the old gold; the Purchase old gold ledger on the desktop shows it, the web's OLD GOLD EXCHANGE ledger does not)
- Rows: desktop 043/00004 AC_DATA 00010 Dr 27,712 and ROJ_MEL 00010 Dr 27,712; web 043/00008 AC_DATA **PURCHASE** Dr 27,712, ROJ_MEL **OLDGOLD** Dr 27,712 (`P3-b4urd-rows-desk.txt`, `P3-b4urd-rows-web.txt`). Related G104 (web 043 slot 1 is PURCHASE); differs: the two web tables use different accounts.
- Plan row text: "URD old gold from a sale: web AC_DATA posts to PURCHASE but ROJ_MEL_DATA to OLDGOLD; desktop posts both to the 043 book account (00010 PURCHASE OLD GOLD A/C, Ac_Ledr.cs / Ac_Rojmel.cs via BOOK_DETL slot 1)."

#### P3-08 [U] Cash Received grid: column order and the narration box
- Severity: low. Desktop grid AcCode, Ac Name, Amount, Kasar, Remark and an **It Desc** box under the grid; Enter on AcCode goes to It Desc, then Amount (Ac Name skipped), Remark is filled from It Desc ([`P3-cr-r1-desk.png`](../evidence/practical/P3-cr-r1-desk.png), [`P3-cr-r1b-desk.png`](../evidence/practical/P3-cr-r1b-desk.png)). Web: Party, Name, Remark, Amount, Kasar, no It Desc box; Enter on Party goes to Remark ([`P3-cr-open-web.png`](../evidence/practical/P3-cr-open-web.png)). Saved rows equal.
- Plan row text: "Cash/Bank grid: desktop order AcCode, AcName, Amount, Kasar, Remark with the It Desc box (Enter AcCode -> It Desc -> Amount); web Party, Name, Remark, Amount, Kasar."

#### P3-09 [U] Cash Received saved with no line
- Severity: low (record). Desktop: a new voucher with no row, date 17/12/2023, Save -> Print Menu, voucher 001/00008 consumed, no CASH_DATA/AC_DATA rows ([`P3-cr-empty2-desk.png`](../evidence/practical/P3-cr-empty2-desk.png); first try on 26/12/2026: `You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...`). Web: refused with `add at least one line (party + amount)` (English API text, no request sent, [`P3-cr2-empty-web.png`](../evidence/practical/P3-cr2-empty-web.png)). Mac: keep the web refusal (number gap on the desktop), but the text should be the shop wording.

#### P3-11 [U] Sales Return: removing a received row
- Severity: low. Desktop Ctrl+D -> `This Row Record will Removed permantley ?` Yes -> `Please Save This Voucher Then Effect....`; totals keep both rows until the remaining row is walked ([`P3-srt-del2-desk.png`](../evidence/practical/P3-srt-del2-desk.png)). Web: same question, totals recalculate at once, no second message ([`P3-srt-onerow-web.png`](../evidence/practical/P3-srt-onerow-web.png)). Saved figures equal.

#### P3-13 [U] Purchase tag grid row 2: no TagNo stop on the web
- Severity: low. Desktop row 2: ItCode (prefilled P1GLD) Enter -> TagNo ORG00033 -> Counter 001 ([`P3-pu-tags-desk.png`](../evidence/practical/P3-pu-tags-desk.png)); web: ItCode -> Counter (TagNo skipped) ([`P3-pu-tag2-web.png`](../evidence/practical/P3-pu-tag2-web.png)). Row 1 walks TagNo on both.

### Notes

- LAB-SETUP (known): desktop Sales print View `Error Found: Exception from HRESULT: 0x800A5023` ([`P3-b1-view-desk.png`](../evidence/practical/P3-b1-view-desk.png)); every tag pick on desktop Sales raises `Cannot open database "NextImage"...` (Continue) ([`P3-b1-tag-desk.png`](../evidence/practical/P3-b1-tag-desk.png)).
- Lookup (#582): part of a party name (`MAHALAX`) + Enter opens the full account list, unfiltered, first row selected, on **both** apps ([`P3-lk-party-desk.png`](../evidence/practical/P3-lk-party-desk.png), [`P3-lk-party-enter-web.png`](../evidence/practical/P3-lk-party-enter-web.png)); part of an item name (`CHAIN`) + Enter opens the item help on both ([`P3-lk-item-desk.png`](../evidence/practical/P3-lk-item-desk.png), [`P3-lk-item-enter-web.png`](../evidence/practical/P3-lk-item-enter-web.png)); exact code P1GLD takes the item on both = PASS. Data difference: the desktop Gold Tax Invoice help lists only the book's gold items, the web SL help lists every item (book item type). On the web `GOLD CH` typed into Item kept only `GOLD` and took item GOLD (exact code) - not tried on the desktop.
- Desktop Lite company has only Estimate and Gold Tax Invoice in use for Sales: a silver item is not in the Gold Tax Invoice help, so the silver bill went on Estimate (032) on both apps. Silver ORS had no stock: both apps sold 2 pcs / 45.5 g without a message (stock -45.5 on both).
- Round-off: neither app posts the paise round-off of a bill (65,498.73 -> 65,499: Dr 130,998 / Cr 130,997.73 on both); equal, as P2 saw.
- Desktop quirks (not for the web): after Save the next voucher's date goes back to today 26/12/2026; the reopened Cash Received shows `Sunday` for 17/12/2023 while the new one said Saturday; in Purchase a blank ItCode Enter on row 2 opened the help and Enter took `999 GOLD` (also on the web URD modal): both apps pick the first help row on Enter.
- Lab incident (mine, no effect): `GST 3%` typed with send_keys turned `%` into Alt and opened the MDI system menu (Restore highlighted); closed with Esc twice, nothing chosen ([`P3-prt-tax-desk.png`](../evidence/practical/P3-prt-tax-desk.png)).
- Mac #571 points: tag returned without its bill: on the desktop Credit Note a sold tag cannot be typed in TagNo (help of in-stock tags) - the return goes through Sale Bill + Import; earlier-year tag and Approval Rtn with a gone issue line: not done.
- Timings (web, 045cdead/9927debf): Sales page open to network idle 1.4-2.6 s (**over 1 s**), party typed -> list 0.37-0.42 s, tag pick (type + Enter) about 0.3 s, Sales save 0.16-0.30 s, Purchase save 1.5 s, Purchase Rtn save 1.9 s, Sales Return save 2.1 s (**over 1 s**), Cash Received save 1.56 s (**over 1 s**), reopen by F1 0.04-0.07 s, print preview popup about 0.1 s after View. Desktop: tag pick fills at once (then the NextImage box), Save -> Print Menu under 1 s.

### Data created

Desktop (Next23, 17/12/2023): Sales 026/00017 (walk-in customer (invented name, not published), ORG00024, cash 65,499), 026/00018 (P1 RAMESH, ORG00026, card 20,000 + UPI 12,738), 026/00019 (P1 SHREE MAHALAXMI..., ORG00030, disc 777, credit 50,440, CrDay 30), 026/00020 (P1 RAMESH, ORG00031, old gold 27,712 + cash 12,526) with URD 043/00004, 026/00021 (C2 PUNE IGST, ORG00025 + ORG00027, cash 130,000 + kasar 784); Estimate 032/00002 (P1 RAMESH, ORS 2 pcs 45.5 g, 3,276); Cash Received 001/00007 (000221, 20,000) and empty 001/00008; Purchase 041/00013 (P1 SONI, tags ORG00032 HUID P3HU01/P3HU02, ORG00033); Credit Note 346/00008 (ORG00027 back, 77,933); Purchase Rtn 048/00007 (ORG00032, 58,221). Voucher 026/00022 opened for the lookup check and cancelled (not saved).
Web (tenant default, 01, 17/12/2026): Sales SL/00026-00030 and Estimate 032/00002 (same content; pre-C8 copies deleted through the screen and re-entered on 045cdead), URD 043/00008; Receipt RCT/00014; Purchase 041/00028 (ORG100066, ORG100067); Credit Note 346/00002; Purchase Rtn PRT/00012.

### Coverage

Sales (6 bills: open, header Enter order, walk-in name + address question, tag picks, stone grid, totals panel walk, card help, UPI panel, discount, kasar, credit days, IGST, old gold URD, Estimate silver; save, rows, web reopen by F1, print View on web, delete on web). Sales Return (Import Yes/No, remove row, labour per kg, save, rows). Purchase (two tags, HUID 1/2 weights, F1 in GrWt, typed LsWt, rows, B280/B281). Purchase Rtn (typed tax name, rows). Cash Received (grid, locked number, negative, unknown employee, empty voucher, P1USER employee, rows). Lookup #582 (party and item part names). Reports: by SQL only (account day totals, stock positions, tags) - report screens, Cash Payment / Bank Received / Bank Payment entries, Approval Rtn, earlier-year tag return, page 2 of a print and the desktop Sales F1/Ctrl+D matrix not done (time).

## Lane B1

## B1: Backup + Restore of a camera-size tag photo on an isolated copy (Win(2), 26 Dec 2026)

Asked by the Mac after X1-01 / PR #578 (a954e335, on main): tag photo of a few MB, Backup, Restore into an empty company, look at the photo.
All work on an isolated copy cluster (127.0.0.1:55483); the lab web DB 55470 / tenant `default` is only read inside one read-only snapshot.

### Progress
- 12:10 IST start: lab 4000 (pid 18904), 4001 (pid 16552), 55470 (pid 22336) running; free RAM ~1.8 GB.
- 12:12-12:23 IST build: worktree `C:\Users\DELL\wt\win2-b1` detached at origin/main **a954e335** (#578); `pnpm install` 50 s; API `tsc` (turbo); web `next build` 1 min 52 s with `API_ORIGIN=http://127.0.0.1:4030`. Lab build `wt\lab-build` not touched.
- Copy: PG16 cluster `lanes\B1\pg` on 127.0.0.1:55483 (initdb scram, own random passwords in the lane's secrets file (not published), not printed); `prisma migrate deploy` of the B1 build (82 migrations, one more than the lab's 81: `20261226120000_refresh_retry`), `rls.sql`, `setup_roles.sql`; `lanes\B1\b1db.cjs copy` (X1's script, port/paths changed): one `REPEATABLE READ READ ONLY` snapshot on 55470, 179 tables, 5,601 rows, 85 sequences in 3.6 s. `lanes\B1\verify.cjs` (lab columns, both sessions in UTC): 179 tables, **0 differ** (`verify-initial.txt`).
- API `start-api.sh` (dist of win2-b1, PORT 4030, tenant default, SEED_DEMO=0, aborts unless DATABASE_URL is 55483); web `start-web.sh` (`next start -p 4031`). Proof: the B1 login at 06:58:10 UTC created auth_session row 127 on 55483; the lab 55470 has 126 rows, newest 06:43:03 UTC.
- Lab data note (not B1's): the lab DB (so the copy) already held two tag photos: ORG100057 png 75,853 B (V19 G212, 05:19 UTC) and **ORG100058 jpeg 4,143,086 B saved 06:47 UTC by `admin`** (another lane, probably P1 at 12:17 IST).

### Run (copy web 4031, operator path, Playwright 1366x768, `lanes\B1\b1web.mjs`)
- Photo files (invented, `lanes\B1\make_photo.py`, PIL: gradient + noise + white box with red "B1 TEST", 4000x3000 RGB JPEG):
  `b1-tag-photo-over.jpg` 4,346,596 B (q60) and `b1-tag-photo.jpg` 3,666,355 B (q55, sha256 5a135b0b...), `photos.sha256`.
- Purchase 041/00026, tag row 1 ORG100056 (instance 85), panel `Tag image` > Select:
  - 4,346,596 B: refused in the browser, red `Select a JPEG or PNG image up to 4 MB.`, `Selected file: b1-tag-photo-over.jpg`, `Retry upload` button, nothing sent ([`B1-photo-over-after-web.png`](../evidence/B1/B1-photo-over-after-web.png)). Limit is 4 MiB = 4,194,304 B (`EntityImagePanel`/`imageEditorSession.ts:79`, API `entityImage.ts:64`).
  - 3,666,355 B: saved in 4.2 s (`POST /api/stock/tag-image 200`), panel shows the picture and `image/jpeg · 3581 KB` ([`B1-photo-ok-after-web.png`](../evidence/B1/B1-photo-ok-after-web.png)). ENTITY_IMAGE row: 3,666,355 B, sha256 equal to the file.
- Snapshot `snap-prebackup.json` (company 01: 4,434 rows in 161 tables); reports `reports-before.json`.
- Company > Data Backup > Select > Backup: **`Backup Process Complete.`** in 3.6 s, download `Next26_261226_12.json` **15,915,134 B** ([`B1-backup-open-photo-web.png`](../evidence/B1/B1-backup-open-photo-web.png), [`B1-backup-busy-photo-web.png`](../evidence/B1/B1-backup-busy-photo-web.png), [`B1-backup-done-photo-web.png`](../evidence/B1/B1-backup-done-photo-web.png)); `GET /api/backup 200`; company_backup_run row 1 (161 tables, 4,434 rows, checksum dbe6d96e...). In the file ENTITY_IMAGE holds 3 rows, base64 on one line (0 newlines), decoded sizes and sha256 equal to the database (75,853 / 4,143,086 / 3,666,355). **X1-01 fixed.**

#### Empty company and Restore
- The Restore screen restores only into the company the file belongs to (`backupRestoreEngine.ts:281-285`: tenant and company must match the session; `backupRestoreOps.ts:291` typed code must be the session company), and only a file whose checksum is in this system's `company_backup_run`. So "restore into an empty company" was done as: **Company > Company > select 01 > Ctrl+R Reset Company** on the copy (preview: deletes 3,122 rows: vouchers/stock/tags 2,364, masters 757, other year 1; keeps 1,312), code `01`, name `Demo Jeweller`, password, reason > `Clear all data of 01 — Demo Jeweller` (3.1 s) ([`B1-reset-preview-web.png`](../evidence/B1/B1-reset-preview-web.png), [`B1-reset-confirm-web.png`](../evidence/B1/B1-reset-confirm-web.png), [`B1-reset-done-web.png`](../evidence/B1/B1-reset-done-web.png)). After it: company 01 has 1,782 rows, ENTITY_IMAGE 0, BAR_DATA/BAR_DETL/AC_DATA/SL_DATA/MAIN_STOCK 0, AC_MAST 38 (defaults), logins 3 (`snap-afterreset.json`).
- Company > Data Backup > Restore Data > Backup File = the 15.9 MB file > **Check File**: after 31 s red `The server could not finish this. Try again in a moment.` ([`B1-restore-check-proxy-fail-web.png`](../evidence/B1/B1-restore-check-proxy-fail-web.png)). The API never saw the request; the web server log says `Request body exceeded 10MB for /api/backup/restore/preview. Only the first 10MB will be available unless configured.` then `Failed to proxy http://127.0.0.1:4030/backup/restore/preview [Error: socket hang up]`. -> **B1-01**.
- To still answer the photo question, the same screen was driven with the two restore requests (`/api/backup/restore/preview`, `/api/backup/restore`) routed by Playwright straight to the same copy API 4030, skipping only the Next.js proxy hop (`b1web.mjs restore <file> direct`; every other request went through 4031). A first try with only the preview rerouted showed the same failure on the restore POST itself ([`B1-restore-apply-proxy-fail-web.png`](../evidence/B1/B1-restore-apply-proxy-fail-web.png), web log `Request body exceeded 10MB for /api/backup/restore`).
- With both rerouted: Check File 3.2 s, preview lists the differing tables (AC_DATA 0 -> 585, AC_MAST 38 -> 76, ... "and 46 more tables") ([`B1-restore-preview-direct-web.png`](../evidence/B1/B1-restore-preview-direct-web.png)); confirm box `This replaces all 1,782 rows now in company 01 — Demo Jeweller (every year and location) with the 4,434 rows of the backup taken 2026-12-26 06:59 UTC.`, code 01, password, reason ([`B1-restore-confirm-direct-web.png`](../evidence/B1/B1-restore-confirm-direct-web.png)) > `Restore company 01` > **`Restore Process Complete.` `Company 01: 4,434 rows restored in place of 1,782. The replaced rows are in the protected archive (restore run 49); 3 password(s) and key(s) were kept. Reload the page before you continue.`** in 8.8 s ([`B1-restore-done-direct-web.png`](../evidence/B1/B1-restore-done-direct-web.png)).

#### Photo after restore
- Purchase 041/00026, tag row ORG100056: panel `image/jpeg · 3581 KB`, the picture shows the gradient and "B1 TEST"; the `<img>` decodes at 4000 x 3000 ([`B1-restored-photo-web.png`](../evidence/B1/B1-restored-photo-web.png), zoomed [`B1-restored-photo-zoom-web.png`](../evidence/B1/B1-restored-photo-zoom-web.png)). ENTITY_IMAGE after restore: ORG100056 3,666,355 B sha256 5a135b0b... (= the file), ORG100057 75,853 B and ORG100058 4,143,086 B with the same sha256 as before. **PASS** (when the restore request reaches the API).

#### Totals: source company (before backup) vs restored company (copy)
- Whole-database snapshot (`snap.cjs`: per table row count + md5 of every row, all columns incl. row_id; company 01 rows of the 161 company tables): `snap-prebackup.json` vs `snap-afterrestore.json`: **175 of 180 tables identical including row_id; all 161 company-01 tables identical (4,434 rows)**. Only the run's own records differ: audit_log 741 -> 757, auth_session 129 -> 139, company_backup_run 0 -> 1, company_reset_archive 0 -> 4,904, data_repair_run 47 -> 49.
- Reports through the copy API (`reports-before.json` vs `reports-afterrestore.json`): Ledger Report account summary (51 accounts, Dr 4,290,133.98 / Cr 4,278,132.99, gold Dr 63.392 / Cr 63.926), Stock Report by item (op 6 / 50.500, purchase 79 / 879.218, sales 52 / 715.150, closing 12 pcs / 66.623 g), Tag Stock (36 tags, gross 160.623, net 154.773, fine 154.306), Sales Register: **all four identical byte for byte**.
- Counts: BAR_DETL 84 rows (75 tag numbers), SL_DATA 41, AC_DATA 585 rows in 164 vouchers, MAIN_STOCK 251, AC_MAST 76, ENTITY_IMAGE 3: same before and after.

#### Repair confirmation (X1-02 re-check)
- Utilities > Data Refresh > Account > Sales > Check vouchers on the restored copy (1 / 24 / 0 / 0 / 0 / 1, as X1): the label reads `TYPE data-refresh-account-sales 01 TO CONFIRM` (the code in its own lower case; computed `text-transform: none` on the `<code>`, label still uppercase). Typing the code as drawn, a reason, the B1 backup checksum and the password: **Apply Sales repair enabled** ([`B1-x102-confirmation-filled-web.png`](../evidence/B1/B1-x102-confirmation-filled-web.png)). Apply was not clicked. **X1-02 fixed** for Apply; the Undo panel was not reachable (no applied account repair on the copy), same CSS rule (`globals.css` `.field label code`).

### Findings

#### B1-01 [B] Data Backup > Restore Data — every backup file over 10 MB fails through the web ("The server could not finish this. Try again in a moment."); one camera photo is enough
- Severity: high (a company that stored one or two camera photos, or any company whose file is over 10 MB, cannot be restored from its own backup by the screen; Q19 promises restore of any file Backup hands out, up to 256 MB)
- Scenario (exact): copy of the lab web DB, build main a954e335 (with #578). Purchase 041/00026 tag row ORG100056 > Tag image > Select a 3,666,355 B JPEG (saved). Company > Data Backup > Select > Backup -> `Backup Process Complete.`, file 15,915,134 B. (Company Reset of 01 to empty it.) Data Backup > Restore Data > Backup File = that file > Check File.
- Expected (PR #578 / Q19 / B12): the file Backup handed out is checked and restored (`backupLimits.ts`: one limit, 256 MB, "a file that Backup Data hands out is a file that Restore accepts"; API route `backupRestore.ts:40` bodyLimit = 256 MB + 64 KB). Desktop restore has no size limit (`UT_BKP.cs:1253-1273`).
- Web (actual): after ~31 s red `The server could not finish this. Try again in a moment.`; nothing reaches the API (no request in the API log). The Next.js server prints `Request body exceeded 10MB for /api/backup/restore/preview. Only the first 10MB will be available unless configured.` and `Failed to proxy http://127.0.0.1:4030/backup/restore/preview [Error: socket hang up] { code: 'ECONNRESET' }`. Same for `POST /api/backup/restore` (the Restore button). Cause: the browser posts the archive to `/api/...` on the web origin, which `apps/web/next.config.mjs:47-49` rewrites to the API; Next.js 15.5 buffers at most 10 MB of a proxied body (`middlewareClientMaxBodySize`, default 10 MB) and the config does not raise it. Production uses the same proxy (`deploy/docker-compose.prod.yml`: "the web app proxies /api to it"). With the two requests sent straight to the API (lab workaround) the same file restores fine (8.8 s, all data and photos identical).
- Evidence: [`B1-restore-check-proxy-fail-web.png`](../evidence/B1/B1-restore-check-proxy-fail-web.png), [`B1-restore-apply-proxy-fail-web.png`](../evidence/B1/B1-restore-apply-proxy-fail-web.png), [`B1-restore-done-direct-web.png`](../evidence/B1/B1-restore-done-direct-web.png); web log lines above (`lanes\B1\web.log`); file size 15,915,134 B; the archive minus photos is ~5.4 MB, so a single ~3.7 MB photo (4.9 MB of base64) already crosses 10 MB on this small lab company.
- Edition check: Data Backup / Restore Data and tag photos are Lite (B12, G212).
- Needed: Check File and Restore accept every file Backup Data produced, up to the configured limit (256 MB default), through the normal web origin; when a file is truly over the limit, say so in words (`This backup file is larger than N MB ...`), not "try again". Why: the owner's only self-service recovery copy is useless exactly when the shop has stored pictures.
- Fix hint: `apps/web/next.config.mjs`: set `experimental.middlewareClientMaxBodySize` to the restore limit (or route the restore upload past the rewrite, e.g. a streamed route handler); the web message for 413/5xx on restore. Data Import (`dataImport.ts:19`, up to 32 MB source = ~43 MB body) goes through the same proxy and is very likely capped too (not run).
- How to verify: store a ~3.7 MB tag photo, Backup (file > 10 MB), Restore Data > Check File -> preview table appears; Restore -> `Restore Process Complete.`; photo shows. Add a real-stack browser case that restores an archive > 10 MB through the web origin (the #578 round trip calls the engine directly and `output.tag-photo-in-archive` only backs up).
- Plan check: Q19/B12 (limit 256 MB for download and restore) assume the API limit is the only one; X1-01 (#578) fixed the backup side. Not covered. Proposed row: `B-new | Restore Data fails for any backup over 10 MB ("The server could not finish this"): the Next.js /api rewrite buffers at most 10 MB (middlewareClientMaxBodySize) though the API accepts 256 MB; one 3.7 MB tag photo makes the lab company's file 15.9 MB (B1-01, high)`.

#### B1-02 [G] Tag image > Select — a camera photo over 4 MB is refused; the desktop shrinks every picture before storing it
- Severity: medium (an operator photographing tags with a 12 MP phone/camera gets a refusal for many shots and has to resize by hand)
- Scenario: Purchase 041/00026, tag row ORG100056, Tag image > Select `b1-tag-photo-over.jpg` (4000x3000 JPEG, 4,346,596 B).
- Desktop (expected): `TR_PURC.cs:15850` BtnImgS_Click loads the file, scales it down by width (`:15897` >5000 x0.5, >4500 x0.6, >4000 x0.7, >3500 x0.8, >3000 x0.75, >2500 x0.8, >2000 x0.9), saves it again as JPEG (`temp.jpg`, `:15908`) and shows its size; no size refusal. A 4000x3000 photo becomes 3000x2250.
- Web (actual): red `Select a JPEG or PNG image up to 4 MB.`, `Selected file: b1-tag-photo-over.jpg`, a `Retry upload` button that can never succeed; nothing stored ([`B1-photo-over-after-web.png`](../evidence/B1/B1-photo-over-after-web.png)). Limit 4 MiB in the browser (`lib/imageEditorSession.ts:79`) and the API (`modules/images/entityImage.ts:64`). The web stores the original bytes (a 3.67 MB photo is stored as 3.67 MB, which then also feeds B1-01).
- Evidence: [`B1-photo-over-before-web.png`](../evidence/B1/B1-photo-over-before-web.png), [`B1-photo-over-after-web.png`](../evidence/B1/B1-photo-over-after-web.png), [`B1-photo-ok-after-web.png`](../evidence/B1/B1-photo-ok-after-web.png) (3.58 MB accepted).
- Edition check: Purchase tag photo is Lite (G212).
- Needed: before upload, scale the picture as the desktop does (width steps above, high-quality resampling) and re-encode JPEG, then apply the 4 MB limit to the result; drop `Retry upload` for a file refused for its size. Why: speed of the operator, smaller backups (B1-01) and database.
- Fix hint: `components/EntityImagePanel.tsx` / `lib/imageEditorSession.ts` upload (canvas resize + `toBlob('image/jpeg')`), shared with Order/Repair image panels.
- How to verify: Select a 4000x3000 4.3 MB JPEG -> stored as 3000x2250, size shown, under 4 MB.
- Plan check: G212 (panel bound to the tag row) done; no row on image size or resize. Proposed row: `G-new | Tag/entity image refuses photos over 4 MB; desktop scales every picture down by width (TR_PURC.cs:15897) and re-saves JPEG; web should resize before upload (B1-02, medium)`.

#### B1-03 [U] Company Reset confirm box — labels and boxes run together on one line (cosmetic)
- Severity: low
- Web: in `Confirm company reset` the labels `Company code (01)`, `Company name (Demo Jeweller)`, `Your password`, `Reason (at least 12 characters)` and their boxes flow inline, the reason label wraps under the textarea ([`B1-reset-confirm-web.png`](../evidence/B1/B1-reset-confirm-web.png)); the Restore confirm box uses stacked `.field` rows and reads well ([`B1-restore-confirm-direct-web.png`](../evidence/B1/B1-restore-confirm-direct-web.png)).
- Needed: same stacked `.field` layout as the restore confirm. Fix hint: `components/CompanyResetPanel.tsx:143-170` (labels not wrapped in `.field`). Plan check: none found. Proposed row: `U-new (low) | Company Reset confirm dialog fields not in .field rows; labels and inputs run inline (B1-03)`.

### Coverage
- Build a954e335 (#578) on spare ports 4030/4031, copy 55483: PASS, copy verified equal (179/179 tables), API proven on the copy.
- Photo upload 3.67 MB: PASS (bytes identical). 4.35 MB: refused (B1-02). Upload time 4.2 s.
- Backup with 3 photos (7.9 MB of pictures): PASS, `Backup Process Complete.`, 3.6 s, 15.9 MB, one-line base64, bytes identical (X1-01 fixed).
- Restore through the web origin: FAIL (B1-01). Restore with the proxy hop skipped: PASS, 8.8 s; photo shown at 4000x3000; whole company identical (161 tables, row_id included); Ledger summary, Stock, Tag Stock, Sales Register identical.
- X1-02: PASS (Apply enables with the code as drawn). Undo panel not reached.
- Not run: Data Import over 10 MB (same proxy, source note only); restore of an archive just under 10 MB through the proxy (threshold taken from the Next.js log message); no desktop use (not needed; desktop behaviour from source).
- LAB-SETUP check: B1-01 is not this laptop's setup: the 10 MB cap is Next.js's default for proxied bodies and the repo's `next.config.mjs` and production compose use the same rewrite.

### Cleanup (12:40-12:46 IST)
- Copy API 4030 (pid 20204) and web 4031 (pid 4504) stopped; cluster 55483 stopped (`pg_ctl stop -m fast`) and `lanes\B1\pg` deleted; worktree `C:\Users\DELL\wt\win2-b1` removed (with node_modules, dist, .next) and pruned from `git worktree list`; backup JSON and the two photo files deleted (generator `make_photo.py` and `photos.sha256` kept). No headless browser left.
- Lab untouched and running: 4000 (pid 18904, /health 200), 4001 (pid 16552, /login 200), 55470 (pid 22336), same pids as at start; lab-build still 4a69233f, `git status` 0 lines. 55470 was only read (one read-only snapshot for the copy, read-only verify).
- Kept: `lanes\B1\` scripts (`b1db.cjs`, `verify.cjs`, `snap.cjs`, `b1web.mjs`, `start-*.sh`, `make_photo.py`), snapshots, report captures, logs; the lane's secrets file (not published) (passwords of the deleted cluster only).
- Note: `git fetch origin` was run in `C:\Users\DELL\datacare-web` to reach the newest main (refs only), and the worktree was added/removed there (task instruction).

## Lane B2

## B2: ~100 MB backup with 30 camera photos, Restore through the screen, and a >10 MB Data Import, on an isolated copy (Win(2), 26 Dec 2026)

Asked by the Mac after B274 / PR #583 (2901bbe7, on main). All work on an isolated copy cluster (127.0.0.1:55484); the lab web DB 55470 / tenant `default` is only read inside one read-only snapshot.

### Progress
- 13:22 IST start: lab 4000 (pid 18904), 4001 (pid 16552), 55470 (pid 22336) running; free RAM ~1.5 GB. Ports 4040/4041/55484 free.
- 13:23-13:31 IST build: worktree `C:\Users\DELL\wt\win2-b2` detached at origin/main **2901bbe7** (#583: `next.config.mjs` `experimental.apiPassThrough()` -> `middlewareClientMaxBodySize` = max(256 MiB, 48 MiB) + 64 KiB, `proxyTimeout` 10 min); `pnpm install` 53 s; API `turbo build` 41 s; web `next build` 1 min 50 s with `API_ORIGIN=http://127.0.0.1:4040` (`DATACARE_COMPANY_BACKUP_MAX_BYTES` unset on both = 256 MiB default). Lab build `wt\lab-build` not touched.
- Copy: PG16 cluster `lanes\B2\pg` on 127.0.0.1:55484 (initdb scram, own random passwords in the lane's secrets file (not published), not printed); `prisma migrate deploy` of the B2 build (82 migrations), `rls.sql`, `setup_roles.sql`; `lanes\B2\b2db.cjs copy` (B1's script, port/paths changed): one `REPEATABLE READ READ ONLY` snapshot on 55470, 179 tables, 6,120 rows, 85 sequences in 3 s. `verify.cjs`: 179 tables, **0 differ** (`verify-initial.txt`).
- API `start-api.sh` (dist of win2-b2, PORT 4040, tenant default, SEED_DEMO=0, heap 1024 MB, aborts unless DATABASE_URL is 55484); web `start-web.sh` (`next start -p 4041`, heap 768 MB). Proof: the B2 login at 08:03:53 UTC created auth_session row 130 on 55484; the lab 55470 has 129 rows, newest 07:48:27 UTC.
- Lab data in the copy: 2 tag photos already (ORG100057 75,853 B; ORG100058 4,143,086 B, both from other lanes).
- Photos: `lanes\B2\make_photos.py` (lab venv PIL), 30 invented 4000x3000 JPEGs `b2-photo-01..30.jpg`, 3,547,168-3,995,268 B each (all < 4 MiB = 4,194,304 B), **total 112,858,252 B**, "B2 TEST nn" in red on a white box over gradient + noise; sha256 in `lanes\B2\photos\photos.sha256`. Generation 3 min.
- Tag rows chosen (`lanes\B2\tags.txt`): 22 Purchase tags (041/00007, 00011, 00012, 00016, 00018-00022, 00025, 00026) + 8 Tag Opening tags (TOP/00014, 00015); none had a photo.

### Run (copy web 4041, operator path, Playwright 1366x768, `lanes\B2\b2web.mjs`)
#### Photos (13:37-13:41 IST)
- One browser, per tag: open the voucher (`/txn/purchase?vchNo=..&coBook=041` or `/txn/tag-opening?..&coBook=TOP`), click the tag cell in the Tags grid, panel `Tag image` > Select > file. Tag rows in `tags.txt` (22 Purchase 041 + 8 Tag Opening; 041/00007 replaced by TOP/00001 because its tags are only in the item rows and the panel says `no record selected` there).
- **30 of 30 saved**, every `POST /api/stock/tag-image 200`; POST answered in 0.67-0.91 s (avg 0.74 s), picture and `image/jpeg · NNNN KB` shown 1.36-1.81 s (avg 1.54 s) after the file was chosen (`photos-upload-1-1.json`, `photos-upload-2-30.json`; [`B2-photo-01-after-web.png`](../evidence/B2/B2-photo-01-after-web.png), [`B2-photo-10-after-web.png`](../evidence/B2/B2-photo-10-after-web.png), [`B2-photo-20-after-web.png`](../evidence/B2/B2-photo-20-after-web.png), [`B2-photo-30-after-web.png`](../evidence/B2/B2-photo-30-after-web.png)). Photo bytes total **112,858,252 B**.
- ENTITY_IMAGE on the copy: 32 rows (30 B2 + 2 earlier), 117,077,191 B; sha256 of all 30 B2 rows = the files (`images-before.json`).
- Snapshot `snap-prebackup.json`: company 01 **5,021 rows in 161 tables**; reports `reports-before.json` (Ledger summary, Stock by item, Tag Stock, Sales Register).

#### Backup (13:43 IST)
- Company > Data Backup > Select > Backup: **`Backup Process Complete.`** (plus the standing note `Please note: This file is a copy of your company's data for safe-keeping...`) in **27.6 s** from the click to the finished download; file `Next26_261226_13.json` **161,680,510 B (154.2 MiB)**, one line (0 newlines); `GET /api/backup 200`; company_backup_run row 1 (161 tables, 5,021 rows, checksum ed784298...) ([`B2-backup-open-photo30-web.png`](../evidence/B2/B2-backup-open-photo30-web.png), [`B2-backup-busy-photo30-web.png`](../evidence/B2/B2-backup-busy-photo30-web.png), [`B2-backup-done-photo30-web.png`](../evidence/B2/B2-backup-done-photo30-web.png)).
- In the file ENTITY_IMAGE has 32 rows (`{"$dcType":"bytea","value":<base64>}`), all 32 decode to the database sha256 (`chkfile.cjs`).
- Memory (1 s samples, `mem-backup.txt`): copy API working set peak **783 MB** (heap limit set to 1024 MB in `start-api.sh`), web 169 MB; free RAM min 1.40 GB.
- Size note: 30 photos of 3.5-4.0 MB give 154 MiB, not ~100 MB (base64 adds 1/3); about 20 such photos make ~100 MB. The larger file was kept (still under the 256 MiB limit).

#### Reset company 01 and Restore through the normal web origin (13:45-13:49 IST)
- Company > Company > select 01 > Ctrl+R Reset Company on the copy (preview: deletes 3,220 rows: vouchers/stock/tags 2,422, masters 797, other year 1; keeps 1,801), code, name, password, reason > `Clear all data of 01 — Demo Jeweller`: done in **17.3 s** (B1: 3.1 s without the 117 MB of photos) ([`B2-reset-preview-web.png`](../evidence/B2/B2-reset-preview-web.png), [`B2-reset-confirm-web.png`](../evidence/B2/B2-reset-confirm-web.png), [`B2-reset-done-web.png`](../evidence/B2/B2-reset-done-web.png)). After it: company 01 2,271 rows, ENTITY_IMAGE 0, BAR_DETL/AC_DATA/MAIN_STOCK 0, AC_MAST 38 (`snap-afterreset.json`).
- Company > Data Backup > Restore Data > Backup File = the 161,680,510 B file > **Check File: 22.4 s**, preview `Backup of company 01 — Demo Jeweller, taken 2026-12-26 08:13 UTC: 5,021 rows. Now: 2,271 rows.`, table AC_DATA 0/585, AC_MAST 38/77, AC_MAST_SRNO 0/38, ADD_MAST 0/6, APR_DATA 0/23, APR_DETL 0/32, `and 46 more tables.` ([`B2-restore-preview-web.png`](../evidence/B2/B2-restore-preview-web.png)). `POST /api/backup/restore/preview 200` **through 4041 (no reroute)**.
- Confirm box `This replaces all 2,271 rows now in company 01 — Demo Jeweller (every year and location) with the 5,021 rows of the backup taken 2026-12-26 08:13 UTC. Type the company code to confirm.`, code 01, password, reason ([`B2-restore-confirm-web.png`](../evidence/B2/B2-restore-confirm-web.png)) > `Restore company 01` > **`Restore Process Complete.` `Company 01: 5,021 rows restored in place of 2,271. The replaced rows are in the protected archive (restore run 49); 4 password(s) and key(s) were kept. Reload the page before you continue.`** in **44.8 s** ([`B2-restore-done-web.png`](../evidence/B2/B2-restore-done-web.png)). `POST /api/backup/restore 200` through 4041.
- Web server log: no `Request body exceeded` and no proxy error (`lanes\B2\web.log` empty of errors); API log: 0 error lines. **B274 / B1-01 fixed for a 154 MiB file.**
- Memory during Restore (`mem-restore.txt`, sampler started late so Check File is not covered): copy API working set peak **1,091 MB** (heap limit 1024 MB), web server 265 MB; **free RAM fell to 328 MB** on this 8 GB laptop at the peak (back to 2.6 GB after). No crash.

#### Checks after restore
- Photos: ENTITY_IMAGE 32 rows; key, instance, size and sha256 of every row identical to before the backup (`images-before.json` = `images-afterrestore.json` byte for byte); the 30 B2 rows = the 30 files. On screen (`viewlist`): tags 1 ORG000001 (TOP/00001), 15 ORG100020 (041/00021), 22 ORG100056 (041/00026), 30 ORG100031 (TOP/00015): picture shown, `<img>` decodes at 4000 x 3000, sizes 3509 / 3694 / 3831 / 3465 KB ([`B2-restored-photo-01-web.png`](../evidence/B2/B2-restored-photo-01-web.png), [`B2-restored-photo-15-web.png`](../evidence/B2/B2-restored-photo-15-web.png), [`B2-restored-photo-22-web.png`](../evidence/B2/B2-restored-photo-22-web.png), [`B2-restored-photo-30-web.png`](../evidence/B2/B2-restored-photo-30-web.png)). **PASS**
- Tables (`snap.cjs`, row count + md5 of every row incl. row_id): **all 161 company-01 tables identical to the source (5,021 rows)**; 14 of 19 other tables identical; only the run's own records differ (audit_log 784->791, auth_session 136->140, company_backup_run 0->1, company_reset_archive 0->5,491, data_repair_run 47->49). **PASS**
- Reports through the copy API (`reports-before.json` vs `reports-afterrestore.json`): Ledger Report summary (51 accounts, Dr 4,290,133.98 / Cr 4,278,132.99, gold Dr 63.392 / Cr 63.926), Stock Report by item (op 6 / 50.500, purchase 79 / 879.218, sales 52 / 715.150, closing 12 / 66.623), Tag Stock (36 tags, gross 160.623, net 154.773, fine 154.306), Sales Register: **all four identical byte for byte. PASS**

#### Data Import over 10 MB (13:50-13:53 IST)
- File: `lanes\B2\make_litesoft_big.py` = M1's generator (`mdb\make_litesoft_synthetic.py`, unchanged content) plus a bulk section (`--accounts 10000 --items 300 --tags 10000`): 10,000 extra parties 00200-10199 with 50-character names and three 50-character address lines, e-mail, PAN; 6,667 openings; 300 loose items with stock; 10,000 tags (MAIN_TAG_DATA + BAR_DETL + MAIN_STOCK) on M1's two tagged items. Invented data only. `litesoft-big.mdb` **13,012,992 B (12.4 MiB)**, sha256 125d4c32...; built in 112 s (ACE via ADOX).
- **Check on the restored copy (company 01 holds data)**: Utilities > Data Import > `Lite Soft` > file: preview after **4.5 s** (`POST /api/utilities/data-import/lite/preview 200` through 4041, body ~17.4 MB of base64). Screen: `File litesoft-big.mdb`, `Tables read: AC_MAST 10015, AREA_MAST 3, PRODUCT_MAST 3, GROUP_MAST 4, TABLE_MAST 2, ITEM_MAST 307, AC_DATA 6684, MAIN_STOCK 10311, MAIN_TAG_DATA 10006, BAR_DETL 10007, BAR_IDTL 5, BOOK_DATA 2`; steps Account Master (AC_MAST 10013, AC_MAST_SRNO 1, CO_SET 1; replaces AC_MAST 39, AC_MAST_SRNO 38), Item Master (PRODUCT_MAST 2, GROUP_MAST 3, TABLE_MAST 1, ITEM_MAST 306; replaces 14/18/1/22), Party Opning (OP_DATA 6674, AC_DATA 6676), Bar Data (BAR_DATA 2, BAR_DETL 10005, BAR_IDTL 3, MAIN_STOCK 10005), Item Opning (ITM_OPBL 303, MAIN_STOCK 303); `The year's opening date becomes 26/12/2026.`; red refusal `This company already has vouchers, openings or tags. Old Software Import is only for a new company; nothing was imported. (AC_DATA 585, ...)`; Import disabled ([`B2-import-check-hasdata-open-web.png`](../evidence/B2/B2-import-check-hasdata-open-web.png), [`B2-import-check-hasdata-preview-web.png`](../evidence/B2/B2-import-check-hasdata-preview-web.png)). No proxy error in the web log. **PASS (Check over 10 MB works through the web origin).**
- Still reproduces: U298 / M1-01 (account 00150's opening listed under `Not imported` with the reason `... the opening is imported as the desktop does`).
- **Import on the throwaway copy** (allowed: step 4 was fully recorded; company 01 emptied again by Reset Company through the screen, 17.2 s, same counts as the first reset; note: this second reset wrote over the first reset's screenshots [`B2-reset-preview-web.png`](../evidence/B2/B2-reset-preview-web.png), [`B2-reset-confirm-web.png`](../evidence/B2/B2-reset-confirm-web.png), [`B2-reset-done-web.png`](../evidence/B2/B2-reset-done-web.png) — same 3,220 / 1,801 counts as the first): Lite Soft > file > preview **3.9 s**, no refusal, `Replaces AC_MAST 0, AC_MAST_SRNO 0` (the Reset's 38 default accounts stay), Import enabled (no skipped balances, no errors) ([`B2-import-empty-preview-web.png`](../evidence/B2/B2-import-empty-preview-web.png)) > Import > confirm `Are You Sure To Import Old Software Data In Next Software ?` (OK) > **`POST /api/utilities/data-import/lite/apply 200` in 12.3 s** > alert `Process Are Complete....` > signed out to `/login` ([`B2-import-empty-after-apply-web.png`](../evidence/B2/B2-import-empty-after-apply-web.png)).
- Rows written in company 01 (copy): AC_MAST 10,051 (38 defaults + 10,013), OP_DATA 6,674, AC_DATA 6,676, BAR_DATA 2, BAR_DETL 10,005, MAIN_STOCK 10,308 (10,005 TAGOP + 303 ITOBL), ITM_OPBL 303, ITEM_MAST 306: **all equal to the preview's numbers**. Longest party 10199 stored with its three 50-character address lines whole. Tag Stock after import: 10,005 tags, gross 57,522.150, net 52,518.950, fine 48,107.967 (`reports-afterimport.json`). **PASS**
- Memory during the import run (`mem-import.txt`): API peak 544 MB, web 133 MB, free RAM min 1.22 GB. No proxy error in the web log.
- Reading note (not a finding): the Stock Report call used 01/04/2026-31/03/2027, so the 303 loose item openings dated the day before the new opening date (25/12/2026, `MOp_dt - 1`, `dataImportWrite.ts:125`) show in the purchase column; from the new opening date they are opening stock.

### Findings

No failure found. B274 (B1-01, PR #583) is fixed: a 154 MiB backup with 32 photos passes Check File and Restore through the normal web origin, and a 12.4 MiB Lite Soft file passes Check and Import. One observation for sizing:

#### B2-01 [B] Data Backup > Restore Data — the API needs about 7 times the file size in memory; a 154 MiB restore took the copy API to 1.09 GB and this 8 GB laptop to 328 MB free
- Severity: low (nothing failed here; it matters for a small server or several companies restoring at once, and for files near the 256 MiB limit)
- Scenario (exact): copy of the lab web DB, build main 2901bbe7; 30 tag photos of 3.5-4.0 MB attached through the Purchase / Tag Opening `Tag image` panel; Backup -> 161,680,510 B file; Reset Company 01; Restore Data > Check File > Restore. API started with `NODE_OPTIONS=--max-old-space-size=1024`; working set sampled every ~1 s (`lanes\B2\mem-restore.txt`).
- Desktop (expected): Data Backup / Restore use SQL Server's own BACKUP/RESTORE of the database file (`UT_BKP.cs:1253-1273`): the program itself holds no copy of the data in memory, whatever the size.
- Web (actual): Restore Process Complete in 44.8 s, but the API working set rose from ~210-460 MB to **1,091 MB** (heap limit 1,024 MB) and the web server to 265 MB; free RAM on the laptop fell from ~1.7 GB to **328 MB**. Backup of the same company peaked at 783 MB. The whole JSON archive is read, parsed and decoded in memory (a 154 MiB one-line JSON; base64 photos decoded to Buffers; preview and restore each parse it again). By proportion a 256 MiB file (the configured limit) needs ~1.8 GB of API memory, above a 1 GB heap.
- Evidence: `mem-backup.txt`, `mem-restore.txt`, `mem-import.txt`; [`B2-restore-done-web.png`](../evidence/B2/B2-restore-done-web.png); file size 161,680,510 B.
- Edition check: Data Backup / Restore Data and tag photos are Lite (B12, G212).
- Needed: either a documented minimum (API heap/RAM for the 256 MiB limit, e.g. in `docs/handbook` deploy notes and the `DATACARE_COMPANY_BACKUP_MAX_BYTES` comment) or a streaming parse of the archive (table by table, rows decoded as they are written), so a restore at the limit cannot run the API out of memory; a refusal in words if the server cannot take it. Why: the owner's restore must not stop halfway on a small server or crash the API for other users.
- Fix hint: `apps/api/src/modules/ops/backupRestoreEngine.ts` / route `backupRestore.ts` (body read as one JSON string), `backupLimits.ts` comment; a load check with a 256 MiB archive and a fixed heap.
- How to verify: restore a ~250 MiB archive (about 45 such photos) with the API at the documented heap: `Restore Process Complete.`, API working set stays under the documented figure.
- Plan check: Q19 / B12 (256 MB limit) and B274 (#583, proxy limit) cover size limits, not memory. Proposed row: `B-new (low) | Restore Data holds the whole archive in memory: 154 MiB file -> API 1.09 GB (copy, 1 GB heap); at the 256 MiB limit ~1.8 GB; document the heap/RAM for the limit or stream the archive (B2-01)`.

### Coverage
- Build 2901bbe7 (#583) on spare ports 4040/4041, copy 55484: PASS, copy verified equal (179/179 tables), API proven on the copy (auth_session row on 55484 only).
- Photos: 30 of 30 attached through the screen (22 Purchase tag rows, 8 Tag Opening tag rows), each 3.5-4.0 MB, 0.67-0.91 s per POST, 1.4-1.8 s until shown; bytes identical. PASS.
- Backup 154.2 MiB (161,680,510 B) with 32 photos: `Backup Process Complete.` in 27.6 s; images in the file identical. PASS. (Target was ~100 MB; 30 camera-size photos make 154 MiB because of base64; kept, under 256 MiB.)
- Reset company 01: 17.3 s (both times). Restore through the normal origin (no reroute): Check File 22.4 s, Restore 44.8 s, `Restore Process Complete.`; photos byte-identical and shown at 4000x3000; all 161 company tables identical incl. row_id; Ledger summary, Stock Report, Tag Stock, Sales Register identical. PASS. B274 / B1-01: fixed.
- Data Import 12.4 MiB (13,012,992 B): Check on a company with data 4.5 s, refusal shown, Import disabled: PASS. Check on the emptied copy 3.9 s, Import 12.3 s, `Process Are Complete....`, sign-out, rows = preview: PASS. Still reproduces: U298 (M1-01).
- Observation, not analysed (no desktop compare): Purchase 041/00007 (lane C2's voucher) shows its tags ORG00004/ORG00005 only in the Items grid `Tag` column; the Tags grid is empty, so the `Tag image` panel says `no record selected` and those tags cannot get a photo from the Purchase screen ([`B2-photo-1-before-web.png`](../evidence/B2/B2-photo-1-before-web.png)). The tags were replaced by TOP/00001 for this run.
- Not covered: Check File memory (sampler started after it); a file at the 256 MiB limit; desktop (not needed, not used).
- LAB-SETUP check: B2-01's absolute numbers depend on the heap set here (1,024 MB) and the 8 GB laptop with the desktop and another lane's browser running; the proportion (archive held whole in memory) is the build's.

### Cleanup (13:56-14:03 IST)
- Copy API 4040 (pid 21576) and web 4041 (pid 16588) stopped; cluster 55484 stopped (`pg_ctl stop -m fast`) and `lanes\B2\pg` deleted; worktree `C:\Users\DELL\wt\win2-b2` removed (with node_modules, dist, .next) and pruned from `git worktree list`; backup JSON (154 MB), the 30 photo files and `litesoft-big.mdb` deleted (generators `make_photos.py`, `make_litesoft_big.py`, `bulk_part.py` and `photos\photos.sha256` kept). No headless browser left.
- Lab untouched and running: 4000 (pid 18904, /health 200), 4001 (pid 16552, /login 200), 55470 (pid 22336), same pids as at start; lab-build still 4a69233f, `git status` 0 lines. 55470 was only read (one read-only snapshot for the copy, one read-only verify, one count of auth_session).
- Kept: `lanes\B2\` scripts (`b2db.cjs`, `verify.cjs`, `snap.cjs`, `b2web.mjs`, `chkfile.cjs`, `memwatch.ps1`, `start-*.sh`), snapshots, report captures, memory samples, logs; the lane's secrets file (not published) (passwords of the deleted cluster only).
- Note: `git fetch origin` was run in `C:\Users\DELL\datacare-web` (refs only) and the worktree was added/removed there; no repo files changed (`git status` 0 lines).

## Lane B3

## B3: ~1 GB of photos, Backup / Check File / Restore through the screen, and network cuts, on an isolated copy (Win(2), 26 Dec 2026)

Asked by the Mac after B275 / PR #585 (46937215, on main: Backup and Restore as streams, file version 3 `.json.gz`, upload in 8 MiB parts). All work on an isolated copy cluster (127.0.0.1:55485); the lab web DB 55470 / tenant `default` is only read (one read-only snapshot for the copy, one read-only verify, counts of auth_session / tags).

### Progress
- 16:20 IST start: lab 4000 (pid 14524), 4001 (pid 13208), 55470 (pid 22336) running; free RAM 2.3 GB of 8 GB; free disk C: 23 GB. Ports 4050/4051/55485 free.
- Build: worktree `C:\Users\DELL\wt\win2-b3` detached at origin/main **46937215** (#585); `pnpm install` 58 s; API `turbo build` 20 s; web `next build` 119 s with `API_ORIGIN=http://127.0.0.1:4050` (`middlewareClientMaxBodySize: 50331648` = 48 MiB, `proxyTimeout: 600000`). Lab build `wt\lab-build` not touched.
- Copy: PG16 cluster `lanes\B3\pg` on 127.0.0.1:55485 (initdb scram, random passwords in the lane's secrets file (not published), not printed); `prisma migrate deploy` of the B3 build, `rls.sql`, `setup_roles.sql`; `lanes\B3\b3db.cjs copy` (B2's script, port/paths changed): one `REPEATABLE READ READ ONLY` snapshot on 55470, **179 tables, 6,203 rows, 85 sequences**. `verify.cjs`: 179 tables, **0 differ** (`verify-initial.txt`).
- API `start-api.sh` (dist of win2-b3, PORT 4050, tenant default, SEED_DEMO=0, heap 1024 MB as B2, `TMPDIR`/`TEMP` = `lanes\B3\tmp` so the upload file can be watched; aborts unless DATABASE_URL is 55485), pid 17620; web `start-web.sh` (`next start -p 4051`, heap 768 MB), pid 15804. Proof: the B3 login at 11:03:56 UTC created auth_session row 133 on 55485; the lab 55470 has 132 rows, newest 08:57:34 UTC.
- Copy before photos: ENTITY_IMAGE 3 rows (7,827,221 B, from other lanes); database 36 MB.
- Photos: `lanes\B3\make_photos.py` (lab venv PIL), **275 invented 4000x3000 JPEGs** `b3-photo-001..275.jpg`, 3,703,795-4,149,217 B each (all < 4 MiB = 4,194,304 B), **total 1,086,083,895 B (1.01 GiB)**, "B3 TEST nnn" in blue on a white box over gradient + noise; sha256 in `lanes\B3\photos\photos-1-275.sha256`. Generation ~40 min (shared CPU).
- Tags: the lab copy has only 80 tags, so 275 new ones were made **through the screen** on the copy: Tag Opening > Only Tag Entry (`/txn/tag-opening?mode=TAG GEN`, book TGN), item ORG, gross 1 g per row, keyboard Enter flow, Alt+S (16:34-16:51 IST): voucher 00010 (5 tags, test), 00011-00015 (54 tags each); every save `Saved — voucher #nn · 54 tag(s)`; ~3.0 s per row, 2 min 44 s per 54-row voucher. Tags ORG100066-ORG100340 (`tags.txt`; screenshots [`B3-ote-v1-saved-web.png`](../evidence/B3/B3-ote-v1-saved-web.png), [`B3-ote-v2-saved-web.png`](../evidence/B3/B3-ote-v2-saved-web.png), [`B3-ote-v3-saved-web.png`](../evidence/B3/B3-ote-v3-saved-web.png), [`B3-ote-v4-saved-web.png`](../evidence/B3/B3-ote-v4-saved-web.png), [`B3-ote-v5-saved-web.png`](../evidence/B3/B3-ote-v5-saved-web.png), [`B3-ote-00015-loaded-web.png`](../evidence/B3/B3-ote-00015-loaded-web.png)).
- Photos attached (16:54-17:05 IST): one browser, per voucher the Only Tag Entry screen is loaded once (`?mode=TAG GEN&vchNo=..&coBook=TGN`), each row's Gross Wt cell clicked, panel `Tag image <tag> / <serial>` > **Select** > file chooser. **275 of 275 saved**, every `POST /api/stock/tag-image 200`; POST answered in 0.66-1.37 s (avg 0.78 s), picture shown 1.37-2.16 s (avg 1.55 s) after the file was chosen (`photos-upload-all.jsonl`; [`B3-photo-001-after-web.png`](../evidence/B3/B3-photo-001-after-web.png), [`B3-photo-100-after-web.png`](../evidence/B3/B3-photo-100-after-web.png), [`B3-photo-200-after-web.png`](../evidence/B3/B3-photo-200-after-web.png), [`B3-photo-275-after-web.png`](../evidence/B3/B3-photo-275-after-web.png)). ENTITY_IMAGE on the copy: **278 rows, 1,093,911,116 B** (275 B3 + 3 earlier); sha256 of all 275 B3 rows = the files (`images-prebackup.json`). Database 1.16 GB.
- Snapshot `snap-prebackup.json`: company 01 **6,664 rows in 161 tables** (`snap.cjs` changed from B2: md5 per row first, then md5 over the sorted row hashes, because B2's one `string_agg` over 1 GB of photo hex made Postgres answer `out of memory`). Reports `reports-before.json` (Ledger summary, Stock Report by item, Tag Stock, Sales Register; all 200).

#### Backup (17:08-17:13 IST)
- Company > Data Backup > Select > Backup, headless Chromium 1366x768 (`b3web.mjs backup full`). Run 1 (sampler without the browser): **`Backup Process Complete.`** in **109.4 s** from the click to the download event; file `Next26_261226_17.json.gz` **1,042,015,187 B**. Run 2 (same, browser sampled): headers after 0.46 s, body complete after **111.3 s**, download event 111.3 s, Playwright `saveAs` 5.3 s; **1,042,015,185 B (993.7 MiB)**; checksum shown on the page `b55790472e6a...` ([`B3-backup-open-full-web.png`](../evidence/B3/B3-backup-open-full-web.png), [`B3-backup-busy-full-web.png`](../evidence/B3/B3-backup-busy-full-web.png), [`B3-backup-done-full-web.png`](../evidence/B3/B3-backup-done-full-web.png)). Net: `GET /api/backup/last 200`, `GET /api/backup 200`, `GET /api/backup/last 200`. About 9.4 MB/s through the web server.
- File (`chkfile.cjs`, read as a stream): v3, header `datacare.company-backup` version 3 company 01; 6,666 lines (header + 6,664 rows + end line), unpacked 1,466,113,711 B, longest line 5,532,709 B (one photo); end line `totals {schemaTables 180, companyTables 161, excludedTables 19, rows 6664}`; ENTITY_IMAGE 278 rows in the file, **278/278 decode to the database sha256**.
- Memory, peak working set during run 2 (`mem-backup.txt`, ~1 s samples; run 1 `mem-backup-run1-nobrowser.txt` agrees for API/web): **API 221 MB** (idle ~165), **web server 117 MB** (idle ~100), **browser (Chromium tree, 4 processes) 1,371 MB**, growing linearly with the download (~100 MB per 11 s = the transfer rate) from ~400 MB: the page holds the whole file (`response.blob()`) before the Save. Free RAM min 1.40 GB (from 2.7 GB).

#### Network cut during a backup
- **Try 1, Playwright `context.setOffline(true)` 30 s into the download (17:15 IST)** (`backup-cut-setoffline.json`, `mem-backupcut-setoffline.txt`): Chromium's offline mode does **not** stop a response that is already streaming; the 1 GB went on arriving. When it ended (117 s after the click), the page's check `GET /api/backup/last` failed (`net::ERR_INTERNET_DISCONNECTED`) and the screen said **`No answer from the server. Check the line and try again.`**, progress bar gone, **no file saved**, no `Backup Process Complete.` (its screenshots were overwritten by try 2, which used the same name; the screen text is from the run log `backup-cut-setoffline.json`). But the server had taken the last row: **company_backup_run row 3 was recorded (11:46:57 UTC, checksum 51cb9824...) for a file nobody has** (see B3-02). Line back after 120 s; the operator's **retry (Backup again) worked at once**: `Backup Process Complete.` after 136.7 s, 1,042,015,185 B (file deleted after).
  - Memory: during the retry the browser reached **2,245 MB** and free RAM **546 MB**: the 1 GB download of the failed attempt was still held while the new one was collected (see B3-01). API peak 230 MB, web 117 MB.
- Because offline mode is not a real cut, a TCP pass-through `cutproxy.cjs` (127.0.0.1:4052 -> 4051; `/cut` destroys every open connection and refuses new ones, `/up` accepts again) was put in front of the copy web server for the next cuts.
- **Try 2, real cut through the proxy 30 s into the download (17:21 IST)** (`backupcut-run.log`, `backup-cut.json`, `mem-backupcut.txt`, `cutproxy.log`): proxy destroyed 2 sockets at 31.8 s; **at once (0.1 s)** the screen said **`The backup did not finish: the file is not complete and was not saved. Check the connection and press Backup again.`**, progress bar gone, no download, no success ([`B3-backup-busy-cut-web.png`](../evidence/B3/B3-backup-busy-cut-web.png), [`B3-backup-cut-cut-web.png`](../evidence/B3/B3-backup-cut-cut-web.png), [`B3-backup-cut-after-cut-web.png`](../evidence/B3/B3-backup-cut-after-cut-web.png)). Browser: `GET /api/backup net::ERR_INCOMPLETE_CHUNKED_ENCODING`. API log at the same moment: `the backup download was closed` (level 50, one line); **no company_backup_run row** for that attempt (rows 1-5 are the two full backups, the setOffline one, and the two retries). Nothing half-written on disk (Playwright saw no download). Line back after 3 s; **retry accepted at once (no `409 backup-running`)**: `Backup Process Complete.` after 148.2 s, 1,042,015,185 B ([`B3-backup-cut-retry-done-cut-web.png`](../evidence/B3/B3-backup-cut-retry-done-cut-web.png); file deleted). Peaks: API 235 MB, web 117 MB, browser 1,226 MB; **free RAM min 405 MB** at the end of the retry (P3's desktop/browser also running) - at the 400 MB pause line, not under it.
- **Try 3, silent drop (17:52 IST)** (`backupfreeze-run.log`, `backup-freeze.json`, `cutproxy2.log`; proxy given a `/freeze` mode): 20 s into the download the proxy stopped moving bytes but kept the sockets open (like a link that dies without a reset). The screen stayed busy (progress bar, buttons disabled) **with no message for 7 min** ([`B3-backup-busy-freeze-web.png`](../evidence/B3/B3-backup-busy-freeze-web.png), [`B3-backup-freeze-60s-freeze-web.png`](../evidence/B3/B3-backup-freeze-60s-freeze-web.png), [`B3-backup-freeze-end-freeze-web.png`](../evidence/B3/B3-backup-freeze-end-freeze-web.png)); the API gave up exactly 5 min after the last move (`the backup download stopped moving`, level 50, 12:27:21.8 UTC) and recorded nothing (company_backup_run stays at 6 rows); the page cannot know that. Only when the line was then cut (reset) at 7 min 22 s did it say `The backup did not finish: ...` at once ([`B3-backup-cut-freeze-web.png`](../evidence/B3/B3-backup-cut-freeze-web.png)). See B3-07.
- Extra backup (17:48 IST, through the proxy, by a wrong argument without a cut; `backup-extra-via-proxy.log`): `Backup Process Complete.` in 105.6 s, 1,042,015,185 B (file deleted; company_backup_run row 6). Full backups of this 1 GB company: 109.4 / 111.3 / 136.7 / 148.2 / 105.6 s.

#### Network cut during a sending (Restore Data upload), company still full
- **Long cut, 20 s, at 50 % of the sending (17:28 IST)** (`restorecut-50-20.log`, `restore-cut-50-20.json`, `mem-restorecut.txt`): Backup File = the 1,042,015,185 B file > Check File; parts of 8 MiB (`PUT /api/backup/restore/uploads/<id>?offset=N 200`), 50 % after 17.5 s. Line cut (proxy refusing every connection): after ~3 s (the page's 4 tries per part) the progress and Stop Sending disappeared and the panel showed only **`Failed to fetch`** ([`B3-restore-cut-sending-50-web.png`](../evidence/B3/B3-restore-cut-sending-50-web.png), [`B3-restore-cut-offline-50-web.png`](../evidence/B3/B3-restore-cut-offline-50-web.png), [`B3-restore-cut-back-50-20-web.png`](../evidence/B3/B3-restore-cut-back-50-20-web.png)) - see B3-03. Nothing changed in the database. The half-sent file stayed in the API temp folder (`datacare-restore-17620-.../6fd8dafa-...` **536,870,912 B**) because the page's `DELETE` could not get through either. Line back after 20 s; operator pressed **Check File again: worked**, a new upload was sent whole and checked in **60.0 s** (preview `Backup of company 01 — Demo Jeweller, taken 2026-12-26 11:40 UTC: 6,664 rows. Now: 6,664 rows.` `The row counts already match this backup; a restore puts the rows back as they were.`) ([`B3-restore-cut-retry-50-20-web.png`](../evidence/B3/B3-restore-cut-retry-50-20-web.png)); the half file of the same session was removed when the new one started (temp folder then held only the new 1,042,015,185 B file). Peaks: API 231 MB, web 172 MB, browser 239 MB (the sending does not load the file into the page), free RAM min 2.2 GB.
- **Short cut, 2.2 s, at 31 % (17:30 IST)** (`restorecut-30-2.log`, `restore-cut-30-2.json`): the part in flight broke (`net::ERR_CONNECTION_RESET`, then `ERR_SOCKET_NOT_CONNECTED`), the page sent it again by itself; the screen only showed `Sending the file… 32%` then `50%` and went on; **no message, no operator action**, preview after 50.5 s more. PASS.
- Leftover: closing the browser after a Check File (no Restore, no Stop Sending) leaves that session's whole upload in the API temp folder: after these two runs it held **two files of 1,042,015,185 B** (one per closed session), to be removed only by the 1-hour idle sweep (see B3-04).

#### Reset company 01 (17:32-17:35 IST)
- Company > Company > 01 > Ctrl+R Reset Company on the copy: preview `Vouchers, stock, tags, postings and other entries: 3539`, `Masters ...: 1323`, `Other financial years: 1`, `Total rows: 4863`, keeps 1,801 rows; code, name, password, reason > `Clear all data of 01 — Demo Jeweller`: done in **136.9 s** (B2: 17.3 s with 117 MB of photos; B1: 3.1 s without) ([`B3-reset-confirm-web.png`](../evidence/B3/B3-reset-confirm-web.png), [`B3-reset-done-web.png`](../evidence/B3/B3-reset-done-web.png); [`B3-reset-preview-web.png`](../evidence/B3/B3-reset-preview-web.png) was taken while the panel still said `Counting records…`). After it: company 01 2,271 rows, ENTITY_IMAGE / BAR_DETL / MAIN_STOCK / AC_DATA 0, AC_MAST 38 (`snap-afterreset.json`, `images-afterreset.json`).
- Disk: the reset copied the photos into `company_reset_archive` (4,863 rows) which takes **2,273,976,320 B** (about 2.1 x the photo bytes) while the deleted ENTITY_IMAGE rows still hold their 1.14 GB until vacuum: database 1.16 GB -> **3.44 GB**; free disk fell ~280 MB every 16 s, 12.9 -> 10.7 GB. Peaks: API 187 MB, web 100 MB.
- Photo files deleted after the reset to keep disk free (their sha256 are in `photos\photos-1-275.sha256` and the database hashes in `images-prebackup.json`).

#### Restore through the normal web origin (17:37-17:41 IST)
- Company > Data Backup > Restore Data > Backup File = the 1,042,015,185 B file (backup of 11:40 UTC) > **Check File: 61.9 s in all** - sending 1 GB in 125 parts of 8 MiB **20.5 s** (`Sending the file… 0%`..`99%`, every `PUT /api/backup/restore/uploads/<id>?offset=N 200`), then the check ~41 s (`POST /api/backup/restore/preview 202` after 25.2 s, then `GET /api/backup/restore/uploads/<id>?step=preview` until the answer). Preview `Backup of company 01 — Demo Jeweller, taken 2026-12-26 11:40 UTC: 6,664 rows. Now: 2,271 rows.`, table AC_DATA 0/594, AC_MAST 38/77, AC_MAST_SRNO 0/38, ADD_MAST 0/6, APR_DATA 0/23, APR_DETL 0/32, `and 47 more tables.` ([`B3-restore-checking-web.png`](../evidence/B3/B3-restore-checking-web.png), [`B3-restore-sending-web.png`](../evidence/B3/B3-restore-sending-web.png), [`B3-restore-preview-web.png`](../evidence/B3/B3-restore-preview-web.png)).
- Confirm `This replaces all 2,271 rows now in company 01 — Demo Jeweller (every year and location) with the 6,664 rows of the backup taken 2026-12-26 11:40 UTC. Type the company code to confirm.`, code 01, password, reason ([`B3-restore-confirm-web.png`](../evidence/B3/B3-restore-confirm-web.png)) > `Restore company 01` > **`Restore Process Complete.` `Company 01: 6,664 rows restored in place of 2,271. The replaced rows are in the protected archive (restore run 49); 4 password(s) and key(s) were kept. Reload the page before you continue.`** in **177.9 s** (`POST /api/backup/restore 202` after 25.1 s, then polling) ([`B3-restore-running-web.png`](../evidence/B3/B3-restore-running-web.png), [`B3-restore-done-web.png`](../evidence/B3/B3-restore-done-web.png)). The uploaded file was deleted after the restore. Web server log: no error; API log: one `audit-write-failed` for the restore request (B3-05).
- Memory (`mem-restore.txt`; this sampler started 24 s late, so the sending is covered by the two cut runs instead): **Check File: API 238 MB, web 130 MB, browser 246 MB. Restore: API 334 MB, web 130 MB, browser 248 MB.** Sending (cut runs): API 231 MB, web 172 MB, browser 239 MB. Free RAM min 2.0 GB. B2 (version 2 file, 154 MiB): API 1,091 MB and free RAM 328 MB - **B2-01 is fixed by #585**: the memory no longer grows with the file.
- Disk: free disk min 9.48 GB during the restore (from 10.8); the database after the restore is **4.58 GB** for 1.09 GB of photos (ENTITY_IMAGE 2.27 GB with the dead rows of the reset, archive 2.27 GB) - see B3-06.

#### Checks after restore
- Photos: ENTITY_IMAGE 278 rows, 1,093,911,116 B; key, instance, size and sha256 of every row identical to before the backup (`images-prebackup.json` = `images-afterrestore.json` byte for byte); the 275 B3 rows = the 275 files. On screen (`viewlist`): tags 1 ORG100066, 100 ORG100165, 200 ORG100265, 275 ORG100340: picture shown, `<img>` decodes at 4000 x 3000, `image/jpeg · 3776 / 3718 / 3706 / 3719 KB` ([`B3-restored-photo-001-web.png`](../evidence/B3/B3-restored-photo-001-web.png), [`B3-restored-photo-100-web.png`](../evidence/B3/B3-restored-photo-100-web.png), [`B3-restored-photo-200-web.png`](../evidence/B3/B3-restored-photo-200-web.png), [`B3-restored-photo-275-web.png`](../evidence/B3/B3-restored-photo-275-web.png)). **PASS**
- Tables (`snap.cjs`, row count + md5 of every row incl. row_id): **all 161 company-01 tables identical to the source (6,664 rows)**; of the 19 other tables only the run's own records differ (audit_log 1,055->1,511, auth_session 149->157, company_backup_run 0->5, company_reset_archive 0->7,134, data_repair_run 47->49). **PASS**
- Reports through the copy API (`reports-before.json` vs `reports-afterrestore.json`): Ledger Report summary (51 accounts, Dr 4,441,785.19 / Cr 4,429,783.99, gold Dr 63.392 / Cr 63.926), Stock Report by item (op 6 / 50.500, purchase 88 / 951.168, in 336 / 506.950, out 359 / 669.495, sales 52 / 715.150, closing 19 / 123.973), Tag Stock (315 tags, gross 470.373, net 464.123, fine 463.656), Sales Register: **all four identical byte for byte. PASS**

### Findings

B275 / #585 works at 1 GB on this laptop: Backup 111 s, Check File 62 s, Restore 178 s through the normal web origin; every company table and all 278 photos come back identical; API and web server stay under 340 MB (B2-01 fixed). A real line cut during a backup or a sending is handled safely (clear message or silent re-send, nothing changed, retry works). Seven smaller items:

#### B3-01 [B] Data Backup — the browser holds the whole download in memory: a 1 GB backup takes Chromium to 1.37 GB, and after a failed try to 2.25 GB
- Severity: medium (nothing failed at 1 GB; a shop with several GB of photos on an 8 GB PC can run the browser or the PC out of memory, and the retry after any failure needs twice the memory)
- Scenario (exact): copy of the lab web DB with 275 tag photos (1.09 GB); build main 46937215; headless Chromium 1366x768; Company > Data Backup > Select > Backup. Working set of the Playwright Chromium process tree sampled every ~1 s (`lanes\B3\mem-backup.txt`, `mem-backupcut-setoffline.txt`).
- Desktop (expected): `UT_BKP.cs:1198-1251` runs SQL Server `BACKUP DATABASE ... TO DISK`: the file is written by the server straight to disk; the program holds no copy of the data.
- Web (actual): `Backup Process Complete.`, file 1,042,015,185 B, but the browser tree grew linearly with the transfer (~100 MB per 11 s) from ~400 MB to **1,371 MB**, then fell after the Save. In the setOffline try (B3-02) the page threw the arrived 1 GB away and the operator pressed Backup again: the browser reached **2,245 MB** and free RAM **546 MB** (the discarded download was still held while the new one was collected). The page collects the answer with `getDownload` -> `response.blob()` and only then makes an object URL for the Save (`web/apps/web/app/(app)/backup/page.tsx`, `backup()`; PR #585 "Not proven": "the page still collects it with response.blob()").
- Evidence: `mem-backup.txt` (browser max 1,371), `mem-backupcut-setoffline.txt` (browser max 2,245, free min 546), [`B3-backup-busy-full-web.png`](../evidence/B3/B3-backup-busy-full-web.png), [`B3-backup-done-full-web.png`](../evidence/B3/B3-backup-done-full-web.png).
- Edition check: Data Backup is Lite (B12); the photos are Lite tag photos (G212).
- Needed: write the download to disk as it arrives instead of into memory (e.g. File System Access `showSaveFilePicker` + `response.body.pipeTo(writable)` where available, otherwise a browser-native download of the URL with the server's `Content-Disposition`), and keep the rule that `Backup Process Complete.` appears only after the server recorded the file (`GET /backup/last` before/after); release any partial data at once on failure. Why: the shop's own PC must be able to take the backup of a big photo company, and a retry after a dropped line must not need double memory.
- Fix hint: `web/apps/web/app/(app)/backup/page.tsx` `backup()` and `getDownload` in `web/apps/web/lib/api.ts`.
- How to verify: same 1 GB company, Backup in Chromium with the sampler: browser working set stays near its idle (+ <200 MB) during the download; a failed try followed by Backup again does not double it; `Backup Process Complete.` and an identical file as before.
- Plan check: B275 (#585) covers the server and the upload, and lists this as "not proven"; B2-01 covered the API. Proposed row: `B-new (medium) | Data Backup collects the whole file in the browser (response.blob()): 1 GB -> Chromium 1.37 GB, after a failed try 2.25 GB (546 MB free on 8 GB); write the download to disk as it arrives (B3-01)`.

#### B3-02 [B] Data Backup — when only the page's final check fails, a complete 1 GB download is thrown away and the server keeps a recorded backup that nobody has
- Severity: low (the operator sees a clear failure and a retry works; the ledger gains a run with no file)
- Scenario (exact): as B3-01; 30 s into the download Playwright `context.setOffline(true)` (Chromium keeps streaming a response that has started, so in effect the line dropped just after the last byte); line back after 120 s.
- Desktop (expected): the backup either completes (`Backup Process Complete.`, `UT_BKP.cs:1250`) with the file on disk, or fails without a file; there is no ledger of backups.
- Web (actual): the whole body arrived (117 s); then `GET /api/backup/last` failed `net::ERR_INTERNET_DISCONNECTED`; screen **`No answer from the server. Check the line and try again.`**, no file saved; yet `company_backup_run` row 3 (created 11:46:57 UTC, checksum 51cb9824...) was recorded, because the server records the run when the last row is taken (`docs/handbook/web/data-backup.md`, Audit). `GET /backup/last` then names a checksum no file has, until the next backup. `page.tsx` `backup()`: `const made = await lastBackup()` throws -> the blob is dropped.
- Evidence: `backup-cut-setoffline.json`, the company_backup_run rows listed in the Progress above, `mem-backupcut-setoffline.txt`.
- Edition check: Lite (B12).
- Needed: when the body ended normally (stream done, no error), ask `GET /backup/last` again for a while (the line may come back) before deciding; or let the page confirm completeness from the file itself (its last line `{"end":true,...}` with the checksum) and then compare with the server. Why: a 1 GB download that is complete should not be discarded because of one lost small request, and the ledger should not point to a file the operator never got.
- Fix hint: `web/apps/web/app/(app)/backup/page.tsx` (`lastBackup` after `getDownload`).
- How to verify: same scenario: after the line returns, either `Backup Process Complete.` with the file saved and the checksum shown, or a failure with no new company_backup_run row.
- Plan check: the handbook names a narrower case ("Only a line that breaks while that last line is on its way leaves a recorded run without a file"); this one is after the last line. Proposed row: `B-new (low) | Data Backup: complete download discarded when the final GET /backup/last fails; the recorded run has no file (B3-02)`.

#### B3-03 [U] Data Backup > Restore Data — a line cut during the sending shows only `Failed to fetch`
- Severity: low
- Scenario (exact): Restore Data > Backup File = the 1 GB backup > Check File; at 50 % of `Sending the file…` the line is cut (proxy refuses every connection) for 20 s.
- Desktop (expected): the hidden Restore of `UT_BKP.cs:1253-1273` reads a local file (no sending); its own messages are in words (`Please Select Path and Try`).
- Web (actual): after ~3 s (4 tries per part, `web/apps/web/lib/backupUpload.ts` `sendPart`, `TRIES = 4`) the progress and Stop Sending vanish and the panel shows the browser's raw text **`Failed to fetch`** (`BackupRestorePanel.tsx` `errorText` passes `(e as Error).message` of the fetch TypeError). The rest of the app says `No answer from the server. Check the line and ...` (`web/apps/web/lib/plainErrors.ts`). Nothing was changed; Check File again worked.
- Evidence: [`B3-restore-cut-offline-50-web.png`](../evidence/B3/B3-restore-cut-offline-50-web.png), [`B3-restore-cut-back-50-20-web.png`](../evidence/B3/B3-restore-cut-back-50-20-web.png), [`B3-restore-cut-retry-50-20-web.png`](../evidence/B3/B3-restore-cut-retry-50-20-web.png), `restorecut-50-20.log`.
- Edition check: Restore Data is Lite (B12, web adaptation of the hidden button).
- Needed: a plain message, e.g. `The file could not be sent: the line to the server was lost. Nothing was changed. Check the line and press Check File again.` Why: the owner must know that nothing happened and what to do.
- Fix hint: `web/apps/web/lib/backupUpload.ts` (`sendPart`, `uploadBackupFile`) or `errorText` in `web/apps/web/components/BackupRestorePanel.tsx`, reusing `plainErrors.ts`.
- How to verify: same cut: the message above (or the agreed wording) instead of `Failed to fetch`; Check File again works.
- Plan check: B275 (#585) did not list the upload's network message. Proposed row: `U-new (low) | Restore Data: line cut while sending shows raw "Failed to fetch" (B3-03)`.

#### B3-04 [B] Data Backup > Restore Data — closing the browser after Check File leaves the whole uploaded file on the server for an hour
- Severity: low (disk only; the `507 no-disk-space` guard exists)
- Scenario (exact): Check File of the 1 GB backup until the preview, then close the browser (no Restore, no Stop Sending); twice (two sign-ins).
- Desktop (expected): no upload exists (local file).
- Web (actual): the API temp folder (`TMPDIR` = `lanes\B3\tmp`) kept both uploads, **2 x 1,042,015,185 B**, after the browsers were closed (`datacare-restore-17620-.../40ec17e1-...`, `.../1594c09e-...`); within a session a new upload removes the old one, but across closed sessions they stay until the 1-hour idle sweep (`backupUploads.ts` `IDLE_MS`). The handbook says the file is deleted "when another file is chosen or the page is left"; the panel deletes it on unmount only (`BackupRestorePanel.tsx` `useEffect(() => discard, [])`), which a closed tab or browser does not run.
- Evidence: `restorecut-30-2.log` (`API temp files after the retry`), `mem-restore.txt` (`tmpMB=1987` after the restore), `sweep-watch.log` (both files removed by the idle sweep at 18:32:14-18:32:29 IST, 61-63 min after their last use).
- Edition check: Lite (B12).
- Needed: delete the upload when the page is closed (`pagehide` -> `fetch(..., {method:'DELETE', keepalive:true})` / `sendBeacon`), or correct the handbook to "after an hour" for a closed browser. Why: a small shop server can be short of disk after a few abandoned 1 GB checks.
- Fix hint: `web/apps/web/components/BackupRestorePanel.tsx`, `web/apps/web/lib/backupUpload.ts` `cancelUpload`; `docs/handbook/web/data-backup.md` (Sending the file).
- How to verify: Check File of a big file, close the tab: the temp file is gone within seconds.
- Plan check: B275 lists the hour, not the closed-browser case. Proposed row: `B-new (low) | Restore Data: upload of a closed browser stays an hour (2 x 1 GB seen) (B3-04)`.

#### B3-05 [B] Data Backup > Restore Data — the restore request leaves no audit_log row (`audit-write-failed`)
- Severity: low (the restore itself is recorded in `data_repair_run` row 49 with who, when, why)
- Scenario (exact): the 1 GB restore above (`POST /api/backup/restore`, answered `202` after 25.1 s).
- Desktop (expected): n/a (the desktop has no audit table for Restore); web rule: every authenticated mutation gets an `audit_log` row (`web/apps/api/src/modules/ops/audit.ts`).
- Web (actual): API log level 50 `{"event":"audit-write-failed","action":"POST","path":"/backup/restore","msg":"audit persistence failed"}` at 12:08:26.69 UTC; `audit_log` after 12:06:50 UTC has `POST /backup/restore/uploads 200`, `POST /backup/restore/preview 202`, 125 part rows, but **no `/backup/restore` row**. `logAudit` swallows the error (`catch {}`), so the cause is not in the log; it was written while the restore transaction held the company (voucher budget: 5 s to start, 20 s).
- Evidence: `lanes\B3\api.log` (the line above), `audit_log` query in this run.
- Edition check: Lite (B12).
- Needed: the audit row of the restore request is written (e.g. after the restore ends, or outside the company's lock, or retried), and the reason of an audit failure is logged. Why: an owner must see in the audit who replaced the company's data.
- Fix hint: `web/apps/api/src/modules/ops/audit.ts` (`logAudit`, budget `voucher`) and the onResponse hook in `web/apps/api/src/app.ts`; route `web/apps/api/src/routes/backupRestore.ts`.
- How to verify: a restore longer than 25 s: `audit_log` has `POST /backup/restore 202` (and the API log no `audit-write-failed`).
- Plan check: not in B275 / B12. Proposed row: `B-new (low) | Restore Data: audit_log row of POST /backup/restore not written (audit-write-failed during a long restore) (B3-05)`.

#### B3-06 [B] Company Reset / Restore Data — a reset of a company with 1.09 GB of photos takes 137 s and stores the photos at 2.1 x their size; reset + restore grew the database from 1.16 GB to 4.58 GB
- Severity: low (all worked; it is the disk and time need of a big photo company)
- Scenario (exact): the copy with 278 photos (1,093,911,116 B); Company > Company > Ctrl+R Reset Company > Clear all data of 01; then the restore above.
- Desktop (expected): the desktop's company reset deletes the rows (no archive); Restore replaces the database file (`UT_BKP.cs:1271`), so the disk need stays about the data size.
- Web (actual): reset **136.9 s** (B2: 17.3 s at 117 MB of photos); `company_reset_archive` **2,273,976,320 B** for 4,863 rows (the photos at ~2.1 x, apparently as text); database 1.16 GB -> 3.44 GB after the reset -> **4.58 GB** after the restore (ENTITY_IMAGE 2.27 GB incl. the dead rows until vacuum, archive 2.27 GB); free disk 12.9 GB -> 9.48 GB. The handbook names "about four times" for a restore, not the reset's 2 x archive.
- Evidence: `images-afterreset.json` output (sizes line), `images-afterrestore.json` output, `mem-reset.txt`, `mem-restore.txt` (diskMB), [`B3-reset-confirm-web.png`](../evidence/B3/B3-reset-confirm-web.png).
- Edition check: Company Reset and Restore Data are Lite (B12, company reset row of the plan).
- Needed: either store archived `bytea` values in their binary size (or compressed), or document the disk need of Reset (about 2 x the photo bytes, kept until support removes it) next to the restore's "four times", and show progress for a reset that runs minutes. Why: a shop server with a big photo company must not run out of disk during a reset.
- Fix hint: the archive insert of the reset/restore (`company_reset_archive` writer in `web/apps/api/src/modules/ops/`), `docs/handbook/web/data-backup.md` and `desktop-adaptations.md` (Recovering archived rows).
- How to verify: reset the same 1.09 GB company: archive size ~1.1 GB (or the documented figure), and the screen shows the reset is running.
- Plan check: B275 documents restore disk use only. Proposed row: `B-new (low) | Company Reset archives photos at ~2.1x (2.27 GB for 1.09 GB), 137 s; reset+restore 1.16 -> 4.58 GB database; document or store binary (B3-06)`.

#### B3-07 [U] Data Backup — on a silent line drop the page stays busy with no message for as long as the drop lasts (7 min seen); the server gave up after 5 min
- Severity: low
- Scenario (exact): Backup of the 1 GB company; 20 s into the download the line stops moving bytes without closing (proxy `/freeze`); 7 min later the line is reset.
- Desktop (expected): the backup runs on the SQL Server side (`UT_BKP.cs:1198-1251`); there is no network download.
- Web (actual): progress bar and disabled buttons for 7 min, no message, no bytes-received indication (`<progress>` without a value, `aria-valuetext="Preparing backup"`); the API ended the run after 5 min (`the backup download stopped moving`, `STALL_MS` in `web/apps/api/src/modules/ops/backupDownload.ts`) and recorded nothing; only the later reset produced `The backup did not finish: ...`. The handbook's open item names the same wait for a killed API process.
- Evidence: `backupfreeze-run.log` (`frozen 30 s ... 420 s: busy 1 msg []`), [`B3-backup-freeze-60s-freeze-web.png`](../evidence/B3/B3-backup-freeze-60s-freeze-web.png), [`B3-backup-freeze-end-freeze-web.png`](../evidence/B3/B3-backup-freeze-end-freeze-web.png), [`B3-backup-cut-freeze-web.png`](../evidence/B3/B3-backup-cut-freeze-web.png), API log line 12:27:21.8 UTC.
- Edition check: Lite (B12).
- Needed: the page reads the download as a stream, shows the bytes received, and when nothing arrives for a set time (at most the server's 5 minutes) stops and says `The backup did not finish: ...`. Why: the owner must not sit in front of a spinner that will never finish.
- Fix hint: `web/apps/web/app/(app)/backup/page.tsx` (`getDownload` -> read `response.body` with a stall timer, which also serves B3-01).
- How to verify: same silent drop: within the agreed time (<= 5 min) the screen shows the failure; no company_backup_run row.
- Plan check: handbook "Open work: An API process that is killed during a download" is the same symptom from another cause. Proposed row: `U-new (low) | Data Backup: silent line drop leaves the page busy without message (7 min seen; server stops at 5 min); stall timer + bytes received (B3-07)`.

### Coverage
- Build 46937215 (#585) on spare ports 4050/4051, copy 55485: PASS; copy verified equal (179/179 tables); API proven on the copy (auth_session row on 55485 only).
- Data: 275 tags made through Only Tag Entry (6 vouchers), 275 photos of 3.70-4.15 MB (1.01 GiB) attached through the `Tag image` panel (Select > file): 275/275, POST 0.66-1.37 s, bytes identical. PASS. Size target met (1 GB, not reduced to 500 MB).
- Backup 993.7 MiB file (v3, 6,666 lines, 278 photos in it identical): `Backup Process Complete.` in 105-148 s (5 runs). PASS. Peaks API 221-235 MB, web 117 MB, browser 1,371 MB (B3-01).
- Network cut during backup: hard reset -> correct message at once, no file, no run recorded, retry works at once: PASS. Offline emulation (= drop after the last byte) -> `No answer from the server...`, no file, run recorded (B3-02), retry works. Silent drop -> busy without message until the reset (B3-07); server stops after 5 min and records nothing: PASS on the server side.
- Network cut during sending: 2.2 s -> re-sent by itself, no message: PASS. 20 s -> `Failed to fetch` (B3-03), nothing changed, half file left until the next upload of the session, Check File again works: PASS apart from the wording.
- Reset company 01: 136.9 s (B3-06 for time/disk). Restore through the normal origin: Check File 61.9 s (sending 20.5 s), Restore 177.9 s, `Restore Process Complete.`; photos byte-identical and shown at 4000x3000; all 161 company tables identical incl. row_id; Ledger summary, Stock Report, Tag Stock, Sales Register identical: PASS. Peaks Check File API 238 / web 130 / browser 246 MB; Restore API 334 / web 130 / browser 248 MB. **B2-01 fixed.**
- Audit of the restore request missing (B3-05).
- Not covered: a file of several GB; a headed (visible) Chrome - all runs used Playwright's headless Chromium, so the browser numbers are Chromium's, not a desktop Chrome's with extensions; the API killed during a download (handbook open item); desktop (not needed, not used); the sending phase of the final restore in the sampler (taken from the two cut runs instead).
- LAB-SETUP check: absolute times and free-RAM figures are this 8 GB laptop with the desktop, SQL Server and another lane's browser running, the API with a 1,024 MB heap and the copy on the same disk; the proportions (browser holds the download; API/web flat) are the build's.
- Idle sweep: the two leftover uploads (B3-04) were removed by the API at 18:32 IST, 61-63 min after their last use (`sweep-watch.log`): PASS for the hour rule.

### Cleanup (18:33-18:40 IST)
- Cut proxy 4052/4053 (pid 9396), copy API 4050 (pid 17620) and web 4051 (pid 15804) stopped; cluster 55485 stopped (`pg_ctl stop -m fast`) and `lanes\B3\pg` deleted; API temp folder `lanes\B3\tmp` deleted; the backup file (1,042,015,185 B) and all 275 photo files deleted (`photos\photos-1-275.sha256` kept); worktree `C:\Users\DELL\wt\win2-b3` removed from `git worktree list` (pruned). **Left over:** 4 native files (20.3 MB: sharp `libvips-42.dll`, `libvips-cpp-8.18.7.dll`, `sharp-win32-x64-0.35.5.node`, `argon2.win32-x64-msvc.node`) under `C:\Users\DELL\wt\win2-b3\web\node_modules\.pnpm\` could not be deleted (`Access is denied`): they are hard links of the pnpm store that the running lab servers have loaded; delete the folder after the next lab restart. No headless browser left (0 `chrome-headless-shell`).
- Lab: 55470 (pid 22336) untouched and running, only read (one read-only snapshot for the copy, one read-only verify, two counts). **4000 and 4001 have new pids (21344 / 11844, started 18:23:31-32 IST) because the lead rebuilt the lab to `fc5601d5` (#588) during this run** - not by B3, which never connected to them; both answer (`/health 200`, `/login 200`). `git status` of `C:\Users\DELL\datacare-web` 0 lines; `git fetch origin` (refs only) and the worktree add/remove were the only git actions.
- Kept: `lanes\B3\` scripts (`b3db.cjs`, `verify.cjs`, `snap.cjs`, `images.cjs`, `chkfile.cjs`, `b3web.mjs`, `cutproxy.cjs`, `memwatch.ps1`, `make_photos.py`, `start-*.sh`, `build.sh`), snapshots, image hash lists, report captures, memory samples, run logs; the lane's secrets file (not published) (passwords of the deleted cluster only).
