# Win(2) final side-by-side QA, part 3 (21 Dec 2026): Reports and company utilities

Last part of the final QA ([part 1](WIN2-QA-1.md), [part 2](WIN2-QA-2.md); brief [lab/FINALQA.md](../lab/FINALQA.md)):
lane Q5 (Ledger Report, Stock Report, Tag Stock, Sales Report, Purchase Rpt, Approval Rpt, Order Report, Cash Bank, Gst
Report, HuId Report) and lanes Q6 + Q6B (Company, Year Create, Balance TrFr, Books, User Create, Data Refresh, Data
Backup, Data Import), live Lite desktop vs web `main` **ad98fa0c**, 1366x768. Nothing destructive was run on either app
(no Year Create, Balance TrFr, Data Refresh apply, Backup, Restore or Import; no company setting changed).

## Summary

- **Reports (Q5):** Ledger Report (party rows equal AC_DATA on both), Stock Report (all 8 tabs foot to the same total),
  Cash Bank and Gst Report MATCH; Sales, Purchase, Order and Approval reports show the same vouchers and numbers; 4
  low differences (Order Adjust columns, `-` for zero, raw captions, no name beside a typed filter code). Ledger
  Detail / Voucher Summary screens, Stock InOut picker, Making Summ were not re-shot on the desktop.
- **Company utilities (Q6 web + source, Q6B desktop):** Books MATCHES (rows and messages), Year Create, User Create
  messages and Data Refresh match; 6 low differences, 2 of them only need an entry in desktop-adaptations.md
  (Balance TrFr disabled buttons, User Create data types).
- **No high or medium finding in part 3.**
- **Lab incident (Q6, 21 Dec 00:59):** the desktop program closed when a helper clicked the top-ribbon Exit (application
  exit) and then the Data Backup Exit (`Application.Exit()`, UT_BKP.cs:1126-1131); nothing was saved or backed up; the
  lab rule now forbids the ribbon Exit and the Lite Soft button. **Evidence note:** lane Q5 overwrote some web
  screenshots of part 1 with the same names (`Q-sales-1/12/13/14/20/21-web.png`); the copies in this repository may show
  Q5's screens. The rows they support (B246, U255) were fixed by the Mac since (#492, #490) and are re-verified on the
  next build with fresh evidence.

## New plan rows

| ID | Gap | WP |
|---|---|---|
| U269 | Order Report, Order Adjust: order number, date and name print inside the Band column; Order No / Order Date / Name stay empty | WP-R2 |
| U270 | Report prints: zero amounts `0.00` on the web, `-` on the desktop | WP-R2 |
| U271 | Tag Stock and HuId grids show raw field names as captions | WP-R2 |
| U272 | Approval Rpt, Order Report, Sales Report filters: a typed code shows no name | WP-R2 |
| U273 | Company opens the current company in view; the desktop opens a blank new company | WP-C1 |
| U274 | Books: Enter in Vch Serice with no slot rows loops with Trfr Book | WP-C1 |
| U275 | Balance TrFr with no later year: web disables every button, desktop keeps them live | WP-C1 |
| U276 | Data Import is always listed on the web; the desktop hides it until Ctrl+O | WP-C3 |
| U277 | Data Backup has no Exit on the web | WP-C1 |
| U278 | User Create: web adds Data types A / B / All + Default data type | WP-C1 |

## Lane Q5 (reports)

## QA-Q5 (final side-by-side, lane Q5: Ledger Report, Stock Report, Tag Stock, Sales Report, Purchase Rpt, Approval Rpt, Order Report, Cash Bank, Gst Report, HuId Report)

Desktop: NextDm Lite, company 01, year 2023-24 (`Next23`), its own date 02/12/2026. Web: main ad98fa0c, company 01, 2026-27, 1366x768, today 20/12/2026. Same-content data: Q1 RAMESH (web AC 100220, desktop 000212): 5 AC_DATA rows, Dr 102,172.00 / Cr 117,172.00 on both (the web ledger To date 20/12/2026 hides the one 22/12/2026 receipt, so the web screen shows Cr 107,172.00). Q1 order (4.000 g, rate 6000, labour 450/1800, net 25,800.00, advance 5,000.00) is identical: desktop Order Report order 00003, web order 00007. C3 RAMESH Cr 7,785.00 on both. Q2 RAMESH / C3 SURESH differ only by later web vouchers.
The desktop Crystal viewer WORKS on this laptop today for Approval, Order, Purchase, Sales (it did not for C7): those prints are compared. Where a button raised the Crystal exception box (`Unhandled exception has occurred in your application...`, Sales Reg, noted by C7 too) the part is "not comparable".
Totals verified against SQL on the web: Sales Report footer Net 669,124.00 / Bill Tot 671,968.00 = `SL_DATA` NET_AMT / TOT_AMT sums; Ledger Account Summary footer Dr 35,21,145.18 / Cr 35,23,144.72 differ by 1,999.54 exactly as `AC_DATA` (an opening journal -2,000.00 plus rounding legs; same pattern on the desktop `Next23`); Cash Bank grid after From=01/04/2026 + Enter lists the same rows as `AC_DATA` for CASH.
Lab hazards seen: (1) the lead's terminal window sat over the desktop for about 5 minutes (00:05-00:10) and my first Tag Stock run captured it instead of the app (shots `Q-tag-all-tag-after-desk.png`, `Q-tag-apr-no-after-desk.png` are not usable); my driver now refuses to send any key unless DataCare is the foreground window. (2) I overwrote lane Q1's web evidence files `Q-sales-1-web.png`, `Q-sales-12-web.png`, `Q-sales-13-web.png`, `Q-sales-14-web.png`, `Q-sales-20-web.png`, `Q-sales-21-web.png` (and unreferenced 2/3/4) with my Sales Report shots before I noticed the name clash; my files are now `Q-salesrpt-*`. The Q1 originals are lost; lane Q1 must re-shoot them if it cites them.

| Menu | Verdict | Scenario run | Known open rows re-checked |
|---|---|---|---|
| Ledger Report | MATCHES in content (desktop detail/Vch Summ screens not re-shot: desktop locked by Q6B) | Web: Account Summary (opens ready), Ledger Detail and Voucher Summary for Q1 RAMESH (rows equal `AC_DATA`), footer vs SQL. Desktop: open + live search (`Q-ledger-open-desk.png`, `Q-ledger-s2-desk.png`: Q1 RAMESH summary Cr 15,000.00 = 117,172 - 102,172) | G203, U234, U114, U115 now fixed; U251 not re-run |
| Stock Report | MATCHES (tab order differs: C7-07, recorded) | Desktop all 8 tabs (`Q-stock-open-desk.png`, `Q-stock-item-desk.png`, `Q-stock-design-desk.png` ...) vs web Item/Product/Group/Design/Counter; every tab foots to the same Total row on each app; Item Type Gold / Stock Type All defaults equal | U129, U235 fixed; G112 print not comparable |
| Tag Stock | 1 difference (Q5-03) | Desktop In Tag / Stock Tag / Apr Pending No+Yes dialog (`Q-tag-in-tag2-after-desk.png`, `Q-tag-stock-tag-after-desk.png`, `Q-tag-apr-yes2-dlg1-desk.png`); web all six buttons + Summ + Counter + Apr question (`Q-tag-2-web.png`) | C7-04/05 now present (browser confirm), G206 fixed |
| Sales Report | 1 difference (Q5-02) | Desktop Sales Report / Item Wise / Group / Counter prints for 01/04/2023-31/03/2024 (`Q-salesrpt-sales-report-viewer-desk.png`, `Q-salesrpt-item-wise-viewer-desk.png`); web all 13 buttons; Sales Report footer = `SL_DATA` sums; same 13 buttons and the Credit-note question on both | B10, B102, G53 fixed; C7-06 rejected (inert box) |
| Purchase Rpt | 1 difference (Q5-02) | Desktop Purc Report / Purc Reg / Item Wise / Party Purc (`Q-purch2-purc-report-viewer-desk.png`, `Q-purch2-purc-reg-viewer-desk.png`); web 7 buttons. Voucher 041/00001 C2 MEHTA 562,000.00 + 16,860.00 = 578,860.00 and 041/00003, 043/00001 identical; register Date Total includes the returns on both | B103 fixed |
| Approval Rpt | 1 difference (Q5-04) | Desktop three prints (`Q-appr-approval-isu-viewer-desk.png`, `Q-appr-approval-inout-viewer-desk.png`); web three previews. Lbr/Oth amounts differ because the web approval save stores 0 (B249 area, still open) | G61 part 1: desktop prints weights 3 dec, amounts 2 dec, same as the web grid |
| Order Report | 2 differences (Q5-01, Q5-02) | Desktop Order Report / Advance / Adjust / Bill Wise Adjust / Making Panding prints; web all seven buttons. Q1 order identical (net 25,800.00, adv 5,000.00, customer name Q1 RAMESH filled) | B210, B212 now fixed; Making Summ not re-run (C7-09 closed) |
| Cash Bank | MATCHES (desktop screens from C7, same build) | Web From 01/04/2026 + Enter refills (Tab does not refill, as on the desktop Enter commit), Op Balance row, running balance, Total; CASH rows = `AC_DATA`. Desktop reference `C7-cash2-bank-desk.png` | B02 fixed |
| Gst Report | MATCHES (recorded adaptation) | Web Gstr 1/2/3 + prints; desktop Lite shows only the three Crystal buttons (`C7-gst-open-desk.png`); Section Type refusal is the recorded "grids kept on purpose" row | G57, B224-B226, U244 fixed |
| HuId Report | 1 difference (Q5-03) | Web In/Out/Stock Tag; desktop reference `C7-huid-stocktag-year-desk.png` shows split captions | U236 fixed |

### Findings

#### Q5-01 [U] Order Report, Order Adjust: the order number, date and name print inside the Band column, the three real columns stay empty
- Severity: low
- Scenario: Order Report (From 01/01/2010), Order Adjust, both apps; Q1 RAMESH order exists on both.
- Desktop (expected): columns Order No | Order Date | Name | Order Adv | Order Adjust | Panding Amt, one row per order (`00003  16/12/2023  Q1 RAMESH  5000.00  0.00  5000.00`), TOTAL row (`RP_ALL.cs:8501-8566`, OrdAdvAdj.rpt). Evidence `Q-order-order-adjust-viewer-desk.png`.
- Web (actual): the grid prints `00007 20/12/2026 Q1 RAMESH` as one text in the Band column; Order No, Order Date, Name cells are empty (`Q-order-4-web.png`; `web/apps/api/src/modules/reports/rpAll/orderLayouts.ts:146-160`, group `labelKeys` vchNo/vchDate/acName with the columns declared on level `voucher` that is never emitted).
- Needed: fill the Order No / Order Date / Name cells of each order row (and keep the three amount columns), as the desktop columns.
- How to verify: Order Report > Order Adjust: each row shows number, date, name in their own columns.
- Plan check: not covered (U126 was the wrap issue).

#### Q5-02 [U] Report prints: zero amounts show as `0.00` on the web, `-` on the Lite desktop (Purchase Reg, Order Advance, Sales Item Wise, Approval InOut)
- Severity: low
- Scenario: Purchase Rpt > Purc Reg; Order Report > Order Advance; Sales Report > Item Wise; Approval Rpt > Approval InOut; same kind of data on both.
- Desktop: zero CASH / CARD / Kasar print `-` (`Q-purch2-purc-reg-viewer-desk.png`), Card/Chq/OldGold/Old Silver `-` (`Q-order-order-advance-viewer-desk.png`), Other and MRP `-` (`Q-salesrpt-item-wise-viewer-desk.png`), Panding `-` (`Q-appr-approval-inout-viewer-desk.png`). Crystal number format with zero shown as dash; Item Wise also prints dates as dd/MM/yy (`01/12/23`).
- Web: `0.00` in the same cells (`Q-purch-3-web.png`, `Q-order-3-web.png`, `Q-salesrpt-4-web.png`, `Q-appr-3-web.png`), dates dd/MM/yyyy. Preview grid only; the PDF text was not extracted.
- Needed: same dash-for-zero rule U244 applied to Gst prints, for these four prints (and Item Wise dates dd/MM/yy).
- Plan check: related to U244 (Gst only), U251 (dd/MM/yy on Ledger Hz prints).

#### Q5-03 [U] Tag Stock and HuId grids: column captions are the raw field names (`VchTyp`, `TagNo`, `NetWt`), the desktop shows spaced captions (`Vch Typ`, `Tag No`, `Net Wt`)
- Severity: low
- Desktop: Tag Stock In Tag headers `Vch Typ, Vch No, Vch Date, Day, Tag No, It Code, Counter, Design, Style, Size, Qty, Pcs, Grwt, Net Wt, Lbrprc` (`Q-tag-in-tag2-after-desk.png`; `Lc Code` in Stock Tag, `Q-tag-stock-tag-after-desk.png`); HuId `Vch Typ, Vch No, Stk Date, Tag No, It Code, Net Wt, Hu Id, Hu Wt, Hu Id2, Kr Name, It Rem..., Tag Id` (`C7-huid-stocktag-year-desk.png`, same build, not re-shot).
- Web: `LcCode VchTyp VchNo VchDate TagNo ItCode ... NetWt` (`Q-tag-2-web.png`, `Q-huid-2-web.png`); `web/apps/api/src/modules/reports/tagStockColumns.ts:33-60`, `huidTagReport.ts:485`.
- Needed: split the camel-case captions into words as the desktop grid does, in screen, CSV and Excel.
- Plan check: not covered.

#### Q5-04 [U] Approval Rpt, Order Report, Sales Report: a typed code box shows no name beside it; the desktop fills the name box and moves on
- Severity: low
- Scenario: Approval Rpt, click Pr Code, type `OR`, Enter. Both apps.
- Desktop: name box fills `ORNAMENTS`, focus moves to Gr Code (`Q-apprf-1-desk.png`); Lc Code shows `00 H/O MAIN BRANCH`, every code box has a name box (`Q-appr-open-desk.png`, `Q-order-open-desk.png`, `Q-salesrpt-open-desk.png`). F1 in Gr Code on the desktop showed no list (`Q-apprf-2-desk.png`), so the F1 help is not claimed.
- Web: Pr Code `OR` + Enter moves to Gr Code but no name is shown anywhere, no name box exists (`Q-approval-2-web.png`, `Q-approval-1-web.png`); F1 opens nothing on Sales/Approval/Order code boxes (Playwright `f1c.mjs`), while Purchase Rpt opens the PrName/PrCode help (`Q-f1-purchPr-web.png`). Order Report Pr Code, Gr Code, Item Type are disabled on the web (`order-report/page.tsx:187-203`); not verified against the desktop.
- Needed: show the looked-up name beside Lc Code / Book / Pr Code / Gr Code / Party Code on the three screens, as Purchase Rpt does with its help.
- Plan check: not covered.

### Coverage
Not run on the desktop (lock held by Q6B for about 35 minutes, then Q5 ran out of time; queued cash1, ledger3, tagscroll, gsthuid, inout were cancelled): Ledger Detail / Vch Summ screens, Stock InOut picker, Cash Bank today, Gst/HuId today, Approval F1 help; the C7 shots of the same unchanged desktop build are cited instead. NextDm's "Bill Wise Adjust" button runs OrdAdjBillWise (the web's "Order Wise Bill"); the Jun 2026 source has both buttons: not a finding. Web extras on Purchase Rpt (Group Purc, Party Summ) not shown on the Lite desktop: recorded rows B103. Purchase preview uses lakh grouping (5,62,000.00) where the Crystal print is plain (562000.00): look only.

## Lane Q6 (company utilities, web and source)

## QA-Q6 (final side-by-side, lane Q6: Company, Year Create, Balance TrFr, Books, User Create, Data Refresh, Data Backup, Data Import)

BLOCKED (21 Dec 2026, 00:59:30 IST): **the desktop DataCareNext window is gone, closed by a Q6 keystroke incident** (see Lab incidents). Per LAB.md rule 5 it was not restarted; the lead must relaunch it through Explorer. Desktop comparison stopped after Books; every other menu below was compared on the web and in the source only.

Desktop: NextDm Lite, company 01, year 2023-24 (`Next23`, users in `NextMain`). Web: main ad98fa0c (lab build), company 01, 2026-27, 1366x768. Nothing destructive was run on either app: no Company Reset, Year Create, Balance TrFr run, Data Refresh Apply, Backup, Restore or Import. No company setting was changed. Throwaway data: book `Q6` "q6 test" (made and deleted on both apps: desktop BOOK_DATA/BOOK_DETL 0 rows left; web DELETE 200). User `Q6USER` was made on the web only and deleted there. The web deactivates the user (`LOGIN_ACTIVE N`, D35). The desktop user was never made because the desktop closed.

| Menu | Verdict | Scenario run | Known open rows re-checked |
|---|---|---|---|
| Books | MATCHES | Both apps. Open (focus Book Code). Empty Save gives `Please Insert Book Short Name` and focus goes to Book Short. Code Q6 + Enter on a blank name gives `Error Found : Please Enter Book Name First...`. Name `q6 test` is kept in lower case on both (MS_BOOK_KeyPress skips tBkName, MS_BOOK.cs:2749-2763). Short Q6T. Enter walk: Cur In Use > Transaction Name (OTH EXP) > Item Type > Reset Book > Vch Serice > grid Account Desc r1 > AcCode r1-r3 > Save. Enter on Save gives `Data Are Saved.`. Re-open by code: Tran In/Out and Invoice Type are disabled and the code is read-only on both (MS_BOOK.cs:2564-2566). Delete with a blank code gives `Please Select Product For Delete.` (desktop seen). Delete gives `Are You Sure To Delete This Book now?` (Yes), then `Delete Success.`. Saved rows: BOOK_DATA, plus 3 BOOK_DETL rows SR_NO 1-3 with DATA_TYPE A and BOOK_TYPE F on both. Slot codes differ only by chart: desktop 00008/00001/00042, web PURCHASE/CASH/KASAR (data, as in C6) | G43 still open (BOOK_IDTL baselines, cannot be checked here); the book count (desktop 165, 103 in use; web 53) is seed data (G48/V7 note), not re-filed |
| User Create | web only (desktop BLOCKED) | Web: open (focus name). Empty Save gives `Please Enter User Name.`. Existing name C6USER gives `This User Name already Exist.Please Change User Name...`. Confirm mismatch gives `Password Not Match`. Enter walk name > old > new > confirm > type > Save. `User Are Created.`. LOGIN_MAST CATG U, USER_SET 242 rows x LC 00/01 (C6 coverage). Picking a user in User Name does not fill the name box, the same as the desktop (CboUser_SelectedIndexChanged only loads the rights grid, MS_USER.cs:2473). Delete gives `Are You Sure To Delete This User now?`, then `Delete Success.`. Lite hides the rights grid on both (MS_USER.cs:1489-1495; web D36), so a limited-rights user cannot be made on either app | none open |
| Company | web only (desktop BLOCKED) | Web: open (company 01 in view, focus BODY), New (code 02, Co Type disabled). Not saved (G48: Lite refuses on both, VERIFY-V7) | U246 (Exit) now fixed on the lab build. U249 (focus in Name) is fixed on main by #481 (073f482d), which is **not in ad98fa0c**, so the lab build still opens on BODY. This is expected, not a finding |
| Year Create | web only (desktop BLOCKED) | Web: open 2026-2027 / 01/04/2026 / 31/03/2027 (focus year). Enter walk year > Opening > Closing > Create Year button (desktop: ClDate Tab > BtnSave, MS_YEAR.cs:643, :734). Cancel restores the defaults. Exit leaves. Not created | U245 now fixed (Print, Create Year, Cancel, Exit). Typing another year re-dates the boxes: recorded adaptation "Year Create dates" |
| Balance TrFr | web only (desktop BLOCKED) | Web: open with banner `There Are Not Found New Year Please Creat New Year And Try....`. Buttons Ac Balance, Item Stock, Tag Stock, Sales Order, Approval, Bill Os Trfr, Bill Orna Isu, Item Lot Trfr are all disabled (no later year), then Exit, Cancel. Nothing pressed | G207-G209 buttons now present (done rows) |
| Data Refresh | web only (desktop BLOCKED) | Web: all seven actions opened. Account, Field Update, Approval Adj, Image Data and Clearing Dates each POST only `.../preview` (200). Stock lists areas with "Show vouchers". No Apply pressed | G45, G47, G109 still open (the web page itself says Stock "changes nothing", Apply is per area) |
| Data Backup | web screen; desktop screen seen, Backup never pressed | Desktop `Q-backup-1-desk.png` (Backup Data: Select, Backup Path empty, Backup). Web: Backup without Select gives `Please Select Path and Try` (UT_BKP.cs:1210), and focus goes back to Select | none open |
| Data Import | web only (desktop BLOCKED) | Web: Lite Soft button, `.mdb` chooser, text "meant for a new company ... refused". Not run | G49 still open (no `.mdb`, K02) |

### Findings

No difference was confirmed on both screens (the desktop closed before the second menu). There are no Q6-NN findings. The candidates below come from the source and need a desktop screenshot before they can be filed (see Coverage).

### Lab incidents

1. **Desktop closed (00:59:30 IST).** While leaving Books, my helper clicked the visible button named "Exit". That was the top ribbon's application **Exit** (MDI_FORM `BtnExit_Click`, MDI_FORM.cs:10991-11017), not the form's bottom Exit. It showed `Do your Want to Take Backup Now` (Yes/No; No would have ended the program) (`Q-incident-1-desk.png`, `Q-incident-2-desk.png`). I answered Yes, which opens a Data Backup tab and sets `DC_Main.TakeBkp = true`. I pressed nothing in it except its bottom **Exit**. Because `TakeBkp` is true, UT_BKP's Exit runs `Application.Exit()` (UT_BKP.cs:1126-1131), and the whole desktop closed (`Q-incident-3-desk.png`). No backup was taken and Backup was never pressed. Tabs of other lanes that were open then (Purchase 1, Balance TrFr 137, Company 138, Address 139, Product 140, Group 141, Cash Received 143, Address 144) closed with it. Lane Q5 is affected. **Lead: please relaunch the desktop.** Lesson for the lab: the ribbon "Exit" and the form "Exit" share the caption. After the app Exit prompt, the Backup tab's Exit quits the program.
2. **Lock contention.** While I held the lock, lane Q5's lock write replaced mine (lock read `Q5` and then empty mid-session, 00:53). Two of my clicks were refused by `need_lock`. I re-acquired and finished the step. A desktop MsgBox (`Please Select Product For Delete.`) stayed open for about a minute during this.
3. **Books first save was a keystroke artifact.** Choosing Transaction Name through UIA `select()` saved Q6 at once, with one blank BOOK_DETL row (SR_NO 0, BOOK_INOUT I) and no slot fill (`Q-books-4glitch-desk.png`). I re-opened Q6, pressed Enter on OTH EXP (the slots filled), and saved again. Desktop rows after that: SR_NO 1-3 00008 PURCHASE GOLD A/C, 00001 CASH ON HAND, 00042 KASAR AVAK A/C. (BOOK_INOUT stayed I from the artifact save, because edit mode never resets it, MS_BOOK.cs:2938-2948.) Then the book was deleted.

### Coverage

- **Books** (both apps): fields, defaults, first focus, Enter walk, empty-save message and focus, name-blank message, save message, edit-mode enabled state, blank-code delete message (desktop), delete confirm and success, saved rows: pass. Desktop `Q-books-1/2/3/5/5b/6/7/8/9-desk.png`. Web `Q-books-1/3/4/9-web.png`, `Q-books-emptysave-web.png`, `Q-books-nameblank-web.png`, `Q-books-walk2-web.png`. SQL: BOOK_DATA/BOOK_DETL where CO_BOOK='Q6' on both.
  - Source-only candidate (not filed, no desktop screen): with **no Transaction Name**, web Enter in Vch Serice goes to Trfr Book and back, looping (`Q-books-walk-web.png`). The desktop Enter in Vch Serice does nothing while the grid is empty (`tVchSer_KeyDown`, MS_BOOK.cs:2974-2983), and Trfr Book goes back to Vch Serice (:3052-3059). Low.
- **User Create**: web only (see table). Source-only, not filed: the web Cancel leaves the last message on screen (`Q-user-dup-web.png`). The desktop uses message boxes, so this is not comparable.
- **Balance TrFr**: source-only candidate, low. With no later year the web disables every button (`balance-transfer/page.tsx:114`, "deliberate difference" in its header :19). The desktop leaves them live and Ac Balance asks `Are You Sure To Data Transfer to Next Year ?` (BtmSchm.cs:2729). This is not listed in `desktop-adaptations.md`, so record it there or file it once a desktop screen is taken. The desktop's out-of-scope buttons (Scheme, Dhiran, Loan, Time Ldr, Reparing, Vp, Order Traking, Bullion) are the open owner note from batch 13.
- **Data Import**: source-only candidate, low. The desktop hides the Other > Data Import sidebar item every time the tab is built (MDI_FORM.cs:11872-11875). Only Ctrl+O shows it (:12599-12602). The web lists it plainly (`lib/liteMenus.ts:40`). Not recorded in the plan or adaptations. Needs a desktop screenshot (Other tab before and after Ctrl+O). The desktop Lite Soft button must never be pressed: even **No** ends with `Process Are Complete....` and `Application.Exit()` (UT_IMPORT.cs:8417-8444).
- **Data Refresh**: still open from C6 (source-only, low): the desktop checks the Print right only in Account and Stock (MS_UPDATE.cs:2339, :2676), while the web text says all six actions need it. The web has a seventh action, Clearing Dates, which is part of the recorded check-and-repair design. Web screens `Q-refresh-*-web.png`.
- **Company / Year Create / Balance TrFr / Data Backup / Data Import** web screens: `Q-company-1-web.png`, `Q-company-2-web.png`, `Q-yearcreate-1/2/3-web.png`, `Q-baltr-1-web.png`, `Q-backup-1/2-web.png`, `Q-import-1-web.png`. The desktop side of these (and the User Create desktop scenario) was not run: BLOCKED.
- Not done on purpose: Backup press on either app (Backup without a path on the desktop was refused by the tool's safety classifier, so only the web's `Please Select Path and Try` was seen), any Create/Transfer/Apply/Import, a company save.

## Lane Q6B (company utilities, desktop side)

## QA-Q6B (final side-by-side, lane Q6B: DESKTOP side of the company utilities, finishing QA-Q6)

Desktop: NextDm Lite (relaunched by the lead after the Q6 incident), company 01, year 2023-24 (`Next23`, users in `NextMain`).
Web: main ad98fa0c (lab build), company 01, 2026-27, 1366x768. Web evidence is Q6's (`findings/QA-Q6.md`), reused, not re-shot.
Desktop lock held 01:23:42-01:50:17 IST (one session, over the 10-minute target because the UIA dialog reads are slow; Q5 waited).

Nothing destructive was run. Rule 4c was followed: no click on the top-ribbon Exit, and no click on Lite Soft. Every form was closed with
its own bottom Exit. The helper `lanes/Q6B/q.py formexit` only clicks a `BtnExit` that sits inside the named MDI child form, below y=120.
No Year Create Save, no Balance TrFr Yes, no Data Refresh action button, no Backup/Select, no Import button. No company field was changed.
Throwaway entries that were never saved: book `Q6B` "q6b test" (desktop `BOOK_DATA` `CO_BOOK='Q6B'` 0 rows) and user `Q6BUSER` (desktop
`LOGIN_MAST` still only ABC and C6USER). At the end the desktop was back on the Company ribbon with no tab open (`Q-end-desk.png`).
No other lane's tab was open while I worked.

| Menu | Verdict | Scenario run (desktop; web = Q6) | Known open rows re-checked |
|---|---|---|---|
| Company | 1 difference (low) | Opens `Company 1` in **new** mode: Co Code 02, blank fields, focus Co Name, Work Type Retail, Metal Type Gold, Report Hader Company, Co Type disabled, Company/Tax/Bank Detail tabs (`Q-company-1-desk.png`). Enter on the blank Co Name gives `Please Insert Co Name ...` (`Q-company-2-desk.png`), then OK. Closed with Exit (`Q-company-3-desk.png`). Web: opens company 01 in view mode (`Q-company-1-web.png`) | U246 now fixed. U249 focus: fixed on main (#481), not in ad98fa0c (as Q6 said). The new-vs-view difference is Q6B-01 |
| Year Create | MATCHES (screens); notes | Opens 2026-2027 / 01/04/2026 / 31/03/2027, focus on the year (`Q-yearcreate-1-desk.png`), the same as the web (`Q-yearcreate-1-web.png`). Enter walk: year > Opening Date > Closing Date > **Save** button (`Q-yearcreate-2-desk.png`). The walk stopped there, because Save creates the year with no confirm box (MS_YEAR.cs:1140). Desktop Delete gives `Are You Sure To Delete This User now?` (a desktop copy slip, MS_YEAR.cs:980) and was answered **No** (`Q-yearcreate-3-desk.png`) | U245 fixed. The web has "Create Year" for Save, no Delete, and a years table (U04 done, recorded "Year Create dates") |
| Balance TrFr | 2 differences (low) | On open a MsgBox says `There Are Not Found New Year Please Creat New Year And Try....` (Activated, BtmSchm.cs:2142) (`Q-baltr-1-desk.png`), then OK. All 16 transfer buttons are **enabled**, and the focus is on Ac Balence (`Q-baltr-2-desk.png`). Ac Balence gives `Are You Sure To Data Transfer to Next Year ?` (BtmSchm.cs:2729), answered **No** with a click (`Q-baltr-3-desk.png`). Exit. Web: a banner with the same text, every button disabled, caption "Ac Balance" (`Q-baltr-1-web.png`) | G207-G209 present. The out-of-scope buttons (Scheme, Dhiran, Loan, Time Ldr, Reparing, Vp, Order Traking, Bullion) are still the batch-13 owner note |
| Books (candidate only) | 1 difference (low), confirmed | Code Q6B > name `q6b test` > Short Q6BT > Cur In Use Yes > Transaction Name **blank** > Item Type > Tran In/Out > Invoice Type > ReSet Book > Vch Serice (`Q-books-1-desk.png`, `Q-books-2-desk.png`). Enter in Vch Serice moves the cursor into the grid, row 1 AcCode (`TEXT_ENTRY`), and a second Enter keeps it there (`Q-books-3-desk.png`). Exit, nothing saved | Q6 Books row (MATCHES with a Transaction Name) unchanged |
| User Create | MATCHES (messages and walk); 1 web extra (low) | Opens with focus on Create New User, the User Name combo, User Type User, and Menu Update, Print, Save, Cancel, Delete, Exit (`Q-user-1-desk.png`). Empty Save gives `Please Enter User Name.` (`Q-user-2-desk.png`). C6USER + Enter gives `This User Name already Exist.Please Change User Name...` (`Q-user-3-desk.png`). Q6BUSER > Old > New XA1 > Confirm XB2 gives `Password Not Match` (`Q-user-4-desk.png`). The confirm box is cleared and keeps the focus. Matching confirm > User Type > **Save** button (`Q-user-5-desk.png`). Not saved: Cancel clears, then Exit. The same texts and walk on the web (`Q-user-emptysave-web.png`, `Q-user-dup-web.png`, `Q-user-mismatch-web.png`) | none open. Menu Update = recorded adaptation; Lite rights grid hidden on both (D36) |
| Data Refresh | MATCHES (recorded design); candidate dropped | 6 buttons: Approval Adj, Account, Stock, Field Update, Image Data, Old Field. Focus on Save (empty handler). No date boxes are visible (`Q-refresh-1-desk.png`). No button was pressed: the desktop actions run **at once, with no confirm** (btnAc_Click MS_UPDATE.cs:2334, btnAprUpdate_Click :8809). Web: check-and-repair page, 6 + Clearing Dates (`Q-refresh-1-web.png`) | G45, G47, G109 still open (source; not re-checkable here) |
| Data Backup | 1 difference (low) | Backup Data: Select, Backup Path empty, progress bar, Backup. Bottom bar Print/Save/Cancel/Delete/Exit, focus on Save (`Q-backup-2-desk.png`). Exit (TakeBkp false, so the form only closes). Web: Backup Path, Select, Backup, Cancel, Restore panel, **no Exit** (`Q-backup-1-web.png`) | Restore = recorded adaptation |
| Data Import | 1 difference (low), confirmed | Other ribbon: no Data Import item (`Q-import-1-desk.png`). Ctrl+O on the main window shows it (`Q-import-2-desk.png`). Clicking the Other ribbon again hides it (`Q-import-3-desk.png`). Ctrl+O again and a click on the item opens Data Import with 30 import buttons, focus on Wh Soft (`Q-import-4-desk.png`). Nothing pressed, closed with Exit. Web: Data Import always listed; the page has only Lite Soft (`Q-import-1-web.png`) | G49 still open (no `.mdb`) |

### Q6 source-only candidates: verdicts

1. **Books Enter loop with no Transaction Name:** CONFIRMED, but different from Q6's source reading. The desktop does not stay in Vch Serice. Its grid always has one blank row (`MSG.Rows > 1`), so Enter moves to row 1 AcCode (MS_BOOK.cs:2977-2982). The web loops Vch Serice > Trfr Book > Vch Serice. Filed as Q6B-02.
2. **Balance TrFr buttons disabled with no later year:** CONFIRMED. Filed as Q6B-03.
3. **Data Import sidebar hidden until Ctrl+O:** CONFIRMED. Filed as Q6B-04.
4. **Data Refresh Print-right check:** DROPPED as a finding (cannot be shown on a screen). ABC has every right, and Lite hides the rights grid on both apps (MS_USER.cs:1489-1495, D36), so no user without the Print right can be made. Without such a user, `You Have No Print Rights.....` cannot appear on either app. Pressing Account/Stock to look would run the refresh with no confirm. It stays a source note: the desktop checks the right only in Account, Stock and Mfg (MS_UPDATE.cs:2338, :2675, :32601). The web text says "All six actions need the Print right" (`Q-refresh-1-web.png`).

### Findings

#### Q6B-01 [U] Company — the desktop opens on a blank new company (next code, focus Co Name); the web opens the current company in view
- Severity: low
- Scenario (exact, repeatable): Desktop: Company ribbon > Company. Web: sidebar Company > Company. Nothing typed.
- Desktop (expected): tab `Company 1` opens in add mode. Co Code `02` (next free code), every field blank, defaults Work Type Retail, Metal Type Gold, Report Hader Company. Co Type is disabled. Cursor in Co Name. The search grid lists 01 DATACARE SOFTECH, and a double-click loads it (MSG_DoubleClick, MS_COMPANY.cs:6444-6449). Load ends with `BtnCancel_Click` + `CurActCtrl = tCoName` (MS_COMPANY.cs:5751-5752). Enter on the blank name gives `Please Insert Co Name ...` (tCoName_KeyDown, MS_COMPANY.cs:6522-6526).
- Web (actual): company 01 "Demo Jeweller (Current)" in view mode, with New/Edit buttons, and focus on BODY on ad98fa0c (`mode` starts `'view'`, `web/apps/web/app/(app)/masters/companies/page.tsx:84`). Main #481 adds focus to Co Name, but still in view mode.
- Evidence: `Q-company-1-desk.png`, `Q-company-2-desk.png`, `Q-company-1-web.png`.
- Edition check: no edition branch in Load. Lite refuses to save a second company on both apps (Q6 / V7 note), so only the opening state differs.
- Needed: decide whether the web opens like the desktop (New with the next code, focus Name), or records "opens the current company in view" as an adaptation. Lite cannot add a company, so the second choice is reasonable, but it is not listed in desktop-adaptations.md. Why: operator expectation only, no money effect.
- Fix hint: `masters/companies/page.tsx` initial `mode`, or one line in `docs/handbook/web/desktop-adaptations.md`.
- How to verify the fix: open Company. Either the form is in New with code 02 and focus in Name (and Enter on a blank Name gives `Please Insert Co Name ...`), or the adaptation row exists.
- Plan check: U246 (Exit, fixed), U249 (focus only) do not cover the mode. Related to U249 but differs in add-vs-view.

#### Q6B-02 [U] Books — Enter in Vch Serice with no Transaction Name loops on the web; the desktop goes into the grid
- Severity: low
- Scenario (exact, repeatable): Books > Book Code `Q6B` Enter > Book Name `q6b test` Enter > Book Short `Q6BT` Enter > Cur In Use (Yes) Enter > Transaction Name left blank, Enter > Item Type Enter > Tran In/Out Enter > Invoice Type Enter > ReSet Book Enter > Vch Serice: Enter, Enter. Exit without saving. On the web the same with code Q6 (Q6's run).
- Desktop (expected): the grid always shows one blank row (Sr / Account Desc / AcCode / AcName). Enter in Vch Serice sets `MSG.Col=1, Row=1` and opens the cell editor on row 1 AcCode (tVchSer_KeyDown, MS_BOOK.cs:2974-2983, `MSG.Rows > 1` is true with the blank row). A second Enter stays in that cell. Trfr Book is not on the Enter path; its Enter goes back to Vch Serice (:3052-3059), but the walk never reaches it.
- Web (actual): the grid has a header and no row. Enter in Vch Serice goes to Trfr Book, and Enter there goes back to Vch Serice, so the operator loops and never reaches the grid or Save by Enter. Trfr Book also overlaps the Vch Serice box (`Q-books-walk-web.png`). The web Books page is `web/apps/web/app/(app)/masters/books/page.tsx`.
- Evidence: `Q-books-1-desk.png`, `Q-books-2-desk.png`, `Q-books-3-desk.png` (grey AcCode cell r1), `Q-books-walk-web.png`. SQL: `SELECT COUNT(*) FROM BOOK_DATA WHERE CO_BOOK='Q6B'` = 0 (nothing saved).
- Edition check: Books is a Lite menu; tVchSer_KeyDown has no edition condition.
- Needed: with an empty slot list, Enter in Vch Serice puts the cursor in the slot grid's first row (AcCode), as the desktop does, and Trfr Book is not part of the Enter chain. Fix the Trfr Book overlap too. Why: speed of a trained operator. The loop traps the Enter walk.
- Fix hint: Books page Enter handler for Vch Serice (go to grid row 1 even when no slots are loaded; keep one blank row).
- How to verify the fix: the scenario above. The second Enter lands in grid row 1 AcCode, never in Trfr Book.
- Plan check: no Books row covers the empty-Transaction Enter path (Q6 Books MATCHES was with a Transaction Name). New.

#### Q6B-03 [U] Balance TrFr — with no later year the web disables every button; the desktop keeps them live and asks to confirm
- Severity: low
- Scenario (exact, repeatable): no year after the session year (desktop YEAR_MAST has only 2023-2024; web sees no year after 2026-2027). Open Balance TrFr. Desktop: OK on the box, click Ac Balence, read the box, click **No**.
- Desktop (expected): on open (and on every activation) a MsgBox says `There Are Not Found New Year Please Creat New Year And Try....` (MS_BAL_TRFR_Activated, BtmSchm.cs:2142). Transfer Year is blank. All buttons (Ac Balence, Item Stock, Tag Stock, Sales Order, Approval, Bill Os Trfr, Bill Orna Isu, Item Lot Trfr, ...) are enabled. Nothing disables them (BtmSchm.cs Load :1929-2108). Focus is on Ac Balence. Ac Balence gives `Are You Sure To Data Transfer to Next Year ?` (Yes/No, default Yes, :2729). No returns with nothing written.
- Web (actual): the same text as a red banner, the buttons are drawn disabled (`balance-transfer/page.tsx:114`, `disabled = !ctx?.toYear || busy !== null`), and the header comment calls it a deliberate difference (:19, "weakness 8"). The caption is "Ac Balance"; the desktop's is "Ac Balence".
- Evidence: `Q-baltr-1-desk.png` (box), `Q-baltr-2-desk.png` (buttons live, focus Ac Balence), `Q-baltr-3-desk.png` (confirm), `Q-baltr-1-web.png`.
- Edition check: the buttons shown on the web are Lite tables (WP-C1G). No edition condition disables anything on the desktop.
- Needed: keep the web's safer behaviour, but record it in `docs/handbook/web/desktop-adaptations.md` (Balance TrFr section): "with no later year the buttons are disabled; the desktop leaves them live, and Yes would update AC_MAST before failing". Today it is only in a code comment. Optionally note the caption spelling as kept/corrected. Why: on the desktop a stray Enter on the focused Ac Balence + Yes runs `UPDATE AC_MAST ... AC_MAIN_GR` (:2733) against a missing year. The web's disable is better, but undocumented.
- Fix hint: documentation only (adaptations doc).
- How to verify the fix: the adaptations doc lists it; the screen behaves as now.
- Plan check: not in desktop-adaptations.md (grep "Balance TrFr" section WP-C1G covers G207-G209 only). G207-G209 do not cover it.

#### Q6B-04 [U] Data Import — the desktop hides the Other > Data Import item until Ctrl+O; the web lists it always
- Severity: low
- Scenario (exact, repeatable): Desktop: click the Other ribbon tab and read the sidebar. Press Ctrl+O on the main window (no form open) and read it again. Click Other again. Web: sidebar, Other section.
- Desktop (expected): the Other sidebar shows Daily Rate, Only Tag Entry, Tag Cancel, Tag Print, Stock Adjust, Order Cancel, with **no Data Import**. Each build of the tab sets `SL15.Visible = false` when its hint is "Data Import" (MDI_FORM.cs:11872-11875). Ctrl+O sets it visible (:12597-12602). Clicking the Other tab again rebuilds the list and hides it again. The opened form has 30 import buttons, focus Wh Soft, with Lite Soft among them.
- Web (actual): Data Import is a plain Other menu entry (`web/apps/web/lib/liteMenus.ts:40`). The page offers only Lite Soft (`Q-import-1-web.png`).
- Evidence: `Q-import-1-desk.png` (hidden), `Q-import-2-desk.png` (after Ctrl+O), `Q-import-3-desk.png` (hidden again), `Q-import-4-desk.png` (form), `Q-import-1-web.png`.
- Edition check: the hide/show has no edition condition. It applies to Lite.
- Needed: either hide Data Import behind the same Ctrl+O reveal (a dealer/installer-only action), or record "always listed (admin-only on the web)" as an adaptation. Why: the desktop keeps a one-shot import of old software away from daily operators. Lite Soft on the desktop even ends with `Application.Exit()` (UT_IMPORT.cs:8417-8444).
- Fix hint: `lib/liteMenus.ts` / the sidebar (hidden flag + Ctrl+O), or one adaptation row.
- How to verify the fix: on the web the Other section has no Data Import until Ctrl+O (and loses it again on re-entering the section), or the adaptation row exists.
- Plan check: G49 (no `.mdb`) and the adaptation "Data Import: five steps, no transaction" do not cover menu visibility. New.

#### Q6B-05 [U] Data Backup — the web page has no Exit
- Severity: low
- Scenario (exact, repeatable): open Data Backup on both apps and look at the buttons.
- Desktop (expected): bottom bar Print, Save, Cancel, Delete, **Exit**. With `TakeBkp` false, Exit closes the tab (UT_BKP.cs:1126-1135). Rule 4c: after the ribbon Exit prompt it would instead quit the program.
- Web (actual): Select, Backup, Cancel, and the Restore panel. No Exit button (`web/apps/web/app/(app)/backup/page.tsx` has no Exit).
- Evidence: `Q-backup-2-desk.png`, `Q-backup-1-web.png`.
- Edition check: Data Backup is a Lite menu; the bar has no edition condition.
- Needed: an Exit button (Alt+X) that leaves the page, like the shared ActionBar of the other utilities (U246/U245 precedent). Why: a consistent way out for the operator.
- Fix hint: `backup/page.tsx`, add Exit (router.back()), as in Company/Year Create.
- How to verify the fix: Data Backup shows Exit; Alt+X or a click leaves the page without asking.
- Plan check: U245/U246 (Year Create, Company Exit) are fixed and do not cover Backup. Related but differs in screen.

#### Q6B-06 [U] User Create — the web adds a "Data types A / B / All + Default data type" box that the desktop does not have
- Severity: low
- Scenario (exact, repeatable): open User Create on both apps.
- Desktop (expected): User Name combo, Create New User, Old Password, New Password, Confirm, User Type (User/Admin). No data-type controls (MS_USER.cs InitializeComponent :780-1298, NextDm MS_USER.cs the same).
- Web (actual): a "Data types" group with A, B, All checkboxes and a Default data type select above the name (`UserDataTypeControls`, `web/apps/web/app/(app)/admin/users/page.tsx:312`, `components/DataTypeControls.tsx`). There is also a Users table with Reset password (D35/D34 design).
- Evidence: `Q-user-1-desk.png`, `Q-user-1-web.png`.
- Edition check: Lite desktop form, `MsSoftType = 'L'` branch only hides the rights grid (:1489-1495).
- Needed: confirm this is the recorded per-user data-type design (session data type, B10) and add it to desktop-adaptations.md if it is not listed. Otherwise there is no change. Why: look and documentation only.
- Fix hint: documentation.
- How to verify the fix: the adaptations doc names the box.
- Plan check: D34-D36 cover passwords, deactivation and the rights grid, not the data-type box (not found in desktop-adaptations.md by "User Create").

### Lab incidents

None. The desktop stayed up all session (window present at 01:50:17). One `formexit` call took more than 120 s to return because the dialog scan walks every window, but the form had closed at once (`Q-company-3-desk.png`).

### Coverage

- **Company** (desktop): open state, defaults, first focus, blank-name Enter message, Exit: done. No further Enter walk, because the walk would end on Save of a company. Web side: Q6's screens.
- **Year Create**: defaults, focus, Enter walk to Save, Delete confirm (No), Exit: pass vs web. Print not pressed (no visible effect with rights). Desktop Delete text says "User" (desktop slip, web has no Delete: not filed).
- **Balance TrFr**: open box, enabled state of all buttons (UIA `is_enabled`), Ac Balence confirm (No), Exit. The other buttons were not pressed. Item Stock, Tag Stock, Sales Order and Approval share the same confirm text in the source (:2926, :2174, :3008, :4121). Bill Os Trfr asks nothing (:4651), so it was never clicked.
- **Books** (candidate): blank-Transaction Enter walk. Desktop rows checked: none saved.
- **User Create**: three messages, Enter walk, Cancel, Exit: pass. A real create/delete was not run on the desktop (not needed for the messages).
- **Data Refresh**: screen and buttons only. Nothing pressed (no confirm on the desktop). Print-right candidate dropped (see above).
- **Data Backup**: screen, Exit. Select/Backup not pressed.
- **Data Import**: menu visibility before/after Ctrl+O, form screen, Exit. No import button pressed.
- Helper: `C:\Users\DELL\datacare-lab\lanes\Q6B\q.py`.
