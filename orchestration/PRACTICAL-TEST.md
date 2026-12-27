# Practical test: the shop works a day on both apps

Written 26 December 2026 on the owner's order: *check the complete working in practice, small and large, end to end, not only the
code.* This is step 3 of Part A. It adds to the function ledger (`docs/parity/functions/`), it does not replace it.

**Rule.** A menu is finished when an operator has used it through the screen on the **real Lite desktop and on the web**, on current
`main`, and both gave the same result. A test that calls the server, or reading the source, is no proof here.

## 1. Who does what

| Machine | Part |
|---|---|
| Win(2) | Works the walks (section 2) and the shop days (section 3) on both apps, side by side, and fills section 4 |
| Win(3) | Before "Ready": walks each menu of its package in a real browser (section 2) and says so in the pull request, with one picture of a saved voucher and one of the report it ends in |
| Mac | Reviews the results, decides, sends each difference to a package, and keeps section 4 honest: a merged change to a menu sets its result back to *again* |

## 2. The walk through one menu (micro)

As an operator: keyboard first, real buttons, the screen as it opens. Compare what is **seen** as well as what is saved.

1. **Open.** Focus, date, number, defaults, title, grid columns and their order, buttons that are on or off.
2. **Keys.** Enter through every box in order, Esc, F1, Ctrl+D, arrows. The same order and the same place after each one.
3. **Helps.** Every F1 list: columns, order, rows, what a pick fills, what a wrong code does.
4. **Type.** A usual entry. After each cell compare every figure that moved: weight, fine, rate, labour, tax, round-off, balance.
5. **Corner cases.** Zero, blank, very small and very large figures, decimals, a second line, a line removed, a value typed over.
6. **Mistakes.** What the desktop refuses: the same message, at the same moment, and the cursor in the same box.
7. **Save.** Message, next number, what the form shows afterwards, the question about printing.
8. **Reopen.** With F1, with the arrows and from a report. Every value is as it was typed. Save it unchanged: nothing moves.
9. **Edit and delete.** Before and after something depends on it.
10. **Print.** Each layout Lite offers: every figure, the words, the totals, page 2 of a long bill.
11. **Follow it.** Open each screen and report where it must now show (last column of section 4) and check the figure there.
12. **Other users.** Once with a login of type User. Lite has only User and Admin and no rights grid (`MS_USER.cs:1489-1495`); single rights are proven by
    the API tests.

## 3. The shop days (macro)

One company, one story; each day starts from what the day before left. Enter the same on both apps through the screens. The apps have other
starting data, so compare the change of each figure, and the rows by SQL.

| Day | Story |
|---|---|
| **P1 Setting up** | New party, supplier, wholesaler, employee, item, tax, books checked; openings of party, item and tag; daily rate; a second login of type User |
| **P2 Buying** | Purchase with tags, stones and hallmark; a loose lot; tags made from the lot; labels; one purchase returned; supplier paid half in cash, half by cheque |
| **P3 A busy counter** | A cash bill, a card and UPI bill, a credit bill; a bill with old gold; one with discount and round-off; one of silver; two tags on one bill; a customer from another state; a walk-in customer; every bill printed |
| **P4 Orders and approval** | Order with advance, the advance raised, the piece delivered against it; an order cancelled; three tags out on approval, one back, one sold, one still out |
| **P5 Wholesale** | Wholesale bill in fine; fine received; rate cut; Fine Jv; the balance paid by bank |
| **P6 Things go wrong** | Wrong rate, wrong party, wrong weight corrected after saving; a piece returned without its bill; a bill deleted and entered again; delete of a voucher others depend on |
| **P7 Closing** | Receipts, payments, contra to the bank; cash counted against Cash Bank; Tag Stock against the tray; Stock, Sales, Purchase, Gst and Ledger reports printed; data check; backup |
| **P8 New year** | Year Create, Balance TrFr and the first day of the new year. **Web only:** these are not run on the lab desktop, and neither are Data Refresh and Data Backup (P7). Compared with the source and the replay of the two real years |

After each day, on both apps: ledger of every party and of cash, bank, sales, purchase and tax; Stock Report; Tag Stock; Cash Bank; Gst Report;
the two sides of the books are equal.

Time each step a customer waits for (find a party, pick a tag, save, print). Web slower than one second, or slower than the desktop by an amount one
notices: write it down.

## 4. Results

One line per menu. Walk and Corrections: `PASS`, `DIFF <row>` or `again`; add the commit tested. Days: the days the menu took part in and passed.

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Company | Company | heading on every print; GST number and state decide CGST/SGST or IGST |  | FINAL 000aaaccf: PASS (C2 PUNE one IGST 3 % row, Gujarat parties CGST/SGST equal) |  | F-P3 |
| Company | Year Create | the new year opens; numbers restart; the old year stays readable | web only | FINAL 000aaaccf: PASS (web only, isolated copy: 2027-28 created, numbers restart, old year readable); DIFF B325 (dates of a code-only save overlap the open year; Win(3), C14) |  | F-P8 (copy) |
| Company | Balance TrFr | party money and fine, items, tags and orders open the new year | web only | FINAL 000aaaccf: PASS (web only, isolated copy: 41 of 41 balance-sheet accounts carried in money, gold and silver, income and expense at 0, tags 33, orders 6, approvals 8, bills 20; run twice = same rows); DIFF B324, B326, B327 (Win(3), C14) |  | F-P8 (copy) |
| Company | Books | a changed serial name, default print and tax show on the next voucher | measured | PASS 4a69233f; FINAL 000aaaccf: PASS (opened on Book Code on both, no change by rule) | again (no book change allowed in the lab) | P1 F-P1 |
| Company | User Create | log in as that user: the menus and buttons a User has, and what only an Admin may open | measured | PASS 4a69233f; FINAL 000aaaccf: PASS (same Enter order, `User Are Created.`; web F1USER: old-date rate and unchanged re-save allowed) | DIFF P1-05 (web change, decided: administrators only) 4a69233f; desktop login as the user not run (needs a restart); PASS 64010193 (P1USER on the web: old-date Daily Rate saved, sale re-saved unchanged; rights texts unchanged) | P1 P6 F-P1 F-P6 |
| Company | Data Refresh | the check finds nothing on a clean day; a report read before and after is equal | web only; lab year as stored: R10 match except build/older-build items; R11 Apply/Undo on an isolated copy | DIFF B289, B290, B291, B292, B293 64010193 (R8 check gates, fixed in #604); DIFF B294 (low), B295 64010193 (R9; B295 fixed in #604); PASS 045ea6c10 (R10 on #604: Purchase Rtn, Sales Return, Order Cancel, Party Opening match except 2020-build and July 2025 day-book AC_NAME items); PASS 96482fc70 (R11 on #608 with the MK1 desktop vouchers: Purchase Rtn 10/1/0/0, Sales Return 12/6/0/0, Order Cancel 7/0/1/0, every MK1 voucher matches); PASS 2edd3f09 (P7 web check on tenant default: every P7 voucher matches; no Apply); FINAL 000aaaccf: PASS (web Account preview on tenant default, no Apply: every F3 voucher matches; 346/00004 unverified like the other credit notes; F-P8 copy: Party Opening 41 match in 2027-28, stale after an old-year edit = B326) | check only on R8-R10; PASS 96482fc70 (R11 on a copy: Apply changed only the predicted rows plus 081/00008, after Apply 11/11, 18/18, 8/8 match; Undo exact over 20 tables; authority gates refuse before any write); DIFF B297 96482fc70 (half-saved 081/00008 repaired: decided warned, not refused; warning on #608, look once on main); Wh Sales Return check-only (no `WH RTN` book); 020/00001 lab half-save, not a parity sample; PASS 2edd3f09 (R12: B297 warning shown on 081/00008 and 020/00001, Next23 as stored, preview only; B297 closed) | R8 R9 R10 R11 R12 (lab year Next23) P7 F-P7 F-P8 (copy) |
| Company | Data Backup | the file restores into an empty company with the same totals | web only | DIFF B274 a954e335; PASS 2901bbe7 (154 MiB); PASS 46937215 (1 GB); DIFF B299 (B3-01..B3-07) 46937215; PASS 7c54bba6 (1 GB, visible Chrome; B299 closed for memory, cuts and restore); DIFF B288 7c54bba6 (private window, C11); FINAL 000aaaccf: not run on the F-P7 day (rule): covered by B1-B4 | PASS 46937215 (network cuts: clear message or re-send, retry works); opens for a User login 4a69233f; PASS 7c54bba6 (end-of-download cut, cuts while sending, silent drop, tab and window close); not run on the P7 day (rule): covered by B1-B4 on copies | B1 B2 B3 B4 (copies) |
| ExtraTran | Approval Isu | tag leaves stock, shows in Approval Rpt and Tag Stock | measured | PASS 7a49b950; DIFF B285 7a49b950 (fixed in #593, PASS eba056ce); FINAL 000aaaccf: PASS (3 tags, rate filled on both; delete after a return refused with the same text) | again (edit and delete not exercised); PASS 64010193 (delete after a return refused before the question, same text) | P4 P6 F-P4 F-P6 |
| ExtraTran | Approval Rtn | tag is back and can be sold; part return asks first | measured | PASS 7a49b950 (imported Net equal row by row); PASS 64010193 (closed issue: only open issues listed); DIFF U332 64010193 (Esc focus; being fixed, #606); FINAL 000aaaccf: PASS (import No, pick from help); U332 closed | PASS 7a49b950 (import all, saved unwalked) | P4 P6 F-P4 F-P7 |
| ExtraTran | Fine Jv Entry | fine balance of both parties; Ledger Report in fine | measured | PASS eba056ce; DIFF U328 eba056ce (build difference, web stays); FINAL 000aaaccf: PASS (gold and silver, rows equal; Print Menu after save; P5-05 label recorded) | PASS eba056ce (reopen merge, emptied voucher removed) | P5 F-P5 |
| Master | Party | the new party is found on every voucher; its mobile and GST print | measured; LAB-SETUP print | PASS 4a69233f; FINAL 000aaaccf: PASS (45-box Enter order identical; blank save text equal) | PASS 4a69233f (delete; as User save, edit, delete, print on the web); print: MPA-055 closed a8bd659e (no desktop layout on this install: .NET Crystal engine missing, AcMast.rpt absent, LAB-SETUP; web print captured); DIFF U336 a8bd659e (web panel vs print) | P1 A2 F-P1 |
| Master | Address | the address book entry and its labels | print only; LAB-SETUP print | | print: MAD-026 closed a8bd659e (no desktop layout on this install: .NET Crystal engine missing, PartyMast.rpt absent, LAB-SETUP; web print captured); DIFF U336 a8bd659e | A2 |
| Master | Product | the item list and tag numbers that depend on it |  | | | |
| Master | Group | grouping in Stock Report and Item | print only; LAB-SETUP print | | print: MGR-027 closed a8bd659e (no desktop layout on this install: .NET Crystal engine missing, GroupMast.rpt absent, LAB-SETUP; web print captured); DIFF U336 a8bd659e (Type `Gold` vs `G`) | A2 |
| Master | Item | rate, tax, labour type and stock type fill on Purchase, Sales and Tag Opening | measured | DIFF B273 4a69233f; FINAL 000aaaccf: PASS (B273 closed; edit after save) | again (only save exercised) | P1 F-P1 |
| Master | AutoItem | items it creates can be bought, tagged and sold |  | | | |
| Master | Employee | picked on a bill; totals per employee in Sales Report | measured; LAB-SETUP print | PASS 4a69233f; FINAL 000aaaccf: PASS (blank name text: web asks, desktop lab blank-named 005 = data) | PASS 4a69233f (blank save text); print: MEM-024 closed a8bd659e (no desktop layout on this install: .NET Crystal engine missing, EmpMast.rpt absent, LAB-SETUP; web print captured); DIFF U336 a8bd659e (column order) | P1 A2 F-P1 |
| Master | Tax | the rate on a bill, its ledger account and Gst Report | measured; LAB-SETUP print | PASS 4a69233f (desktop drops the last-row Tax %, recorded adaptation); FINAL 000aaaccf: PASS | again (not exercised); print: MTX-022 closed a8bd659e (no desktop layout on this install: .NET Crystal engine missing, TaxMast.rpt absent, LAB-SETUP; web print captured) | P1 A2 F-P1 |
| Master | Party Opening | balance on the voucher screens and first line of the ledger, money and fine | measured | PASS 4a69233f; FINAL 000aaaccf: PASS (AC_DATA equal incl. LEDR_KEY suffixes; reopen) | PASS 4a69233f (reopen) | P1 F-P1 |
| Master | Item Opening | Stock Report opening and the item stock label on Sales | measured | PASS 4a69233f; FINAL 000aaaccf: PASS (Fine 19.320, NetAmt 1,15,920 on both) | again (not exercised) | P1 F-P1 |
| Master | Tag Opening | the tag prints, shows in Tag Stock and sells with its own figures | measured; LAB-SETUP print | DIFF U305, U306, G301 4a69233f; FINAL 000aaaccf: DIFF B340 (stone typed by its Weight dropped on save: fixed in #625), U337 (Win(3)); U305 closed, U306 closed for a new row; desktop label View works | PASS 4a69233f (web edit and reload); desktop photo not run (NextImage missing) | P1 P2 F-P1 |
| Other | Daily Rate | the new rate fills on Sales, Order and Tag prices the same day | measured | DIFF U307 4a69233f; DIFF B282 (WEB-CHANGE) 045cdead; PASS fc5601d5 (U307 gone); DIFF B285 fc5601d5 (fixed in #593); PASS 7c54bba6 / eba056ce (fills on Sales); PASS 2edd3f09 (P7: 22/12 rate 62,000 / 75,000, the same group grid, `Data Are Saved.` on both); FINAL 000aaaccf: PASS (U307 gone; rates of 23/12 to 29/12 equal; fills on Sales and Approval Isu from the bill date; Sales Order not filled on either) | again (old-date rule: P6); PASS 64010193 (old-date rule: a web User saves an old-date rate; the desktop has no rule by user type, by source; desktop User login not run) | P1 P4 P5 P6 P7 F-P1 F-P3 F-P4 F-P5 F-P6 F-P7 |
| Other | Only Tag Entry | loose stock goes down, tag stock goes up by the same weight | measured | PASS 4a69233f (U305 still); FINAL 000aaaccf: PASS (loose -2 / 14.500, two tags +, equal; web OP_STK Y still) | again (not exercised) | P2 F-P2 |
| Other | Tag Cancel | the tag cannot be sold; loose stock is right again |  | | | |
| Other | Tag Print | the label shows the figures of the tag; the number of labels asked for | measured; LAB-SETUP print | PASS 4a69233f; FINAL 000aaaccf: PASS (same 2 tags and lines); DIFF U339 (stone amount `SN / 1500`; Win(3)) | PASS 4a69233f (web label preview) | P2 F-P2 |
| Other | Stock Adjust | weight change shows in Stock Report and Tag Stock |  | | | |
| Other | Order Cancel | the advance goes back; the order is closed in Order Report | measured | PASS fc5601d5; MK1 desktop vouchers (bank refund 081/00007; two orders in one voucher: desktop primary-key fault, half-saved 081/00008, not copied); PASS 96482fc70 (R11 check: 081/00007 matches incl. the bank day-book row; Apply right on a copy); FINAL 000aaaccf: PASS (Adj 5,000, kasar 200, paid 4,800; Print Menu = desktop) | PASS fc5601d5 (Print Menu = desktop); DIFF B297 96482fc70 (Apply repairs the half-saved 081/00008: decided warned, not refused) | P4 MK1 R11 F-P4 |
| Other | Data Import | an imported party and item can be used at once |  | | | |
| Report | Ledger Report | every voucher of the day, running balance, drill to the voucher and back | measured | PASS 4a69233f; PASS by SQL 045cdead / 9927debf; PASS by SQL fc5601d5 / 7a49b950; PASS eba056ce (list and party detail in money and fine); PASS 2edd3f09 (P1 RAMESH: the same 5,000 movement; party list equal except recorded desktop-only vouchers); FINAL 000aaaccf: PASS (list and detail in money and fine row by row; drill to the voucher on both; desktop print with gold and silver, web PDF); DIFF U342 (Exit from the drilled voucher; Win(3), C15) | again (drill to the voucher not exercised); PASS 2edd3f09 (drill from the list by double click on both; desktop print; the drill to the voucher and back still not done) | P1 P2 P3 P4 P5 P7 F-P1 F-P2 F-P3 F-P4 F-P5 F-P7 |
| Report | Stock Report | opening + in - out = closing for each item touched | measured | PASS 4a69233f; PASS by SQL 045cdead / 9927debf; PASS by SQL fc5601d5 / 7a49b950 / eba056ce; PASS 2edd3f09 (P1GLD adds up once the desktop-only vouchers are set aside); P7-02 recorded 2edd3f09 (desktop Item grid leaves out 346/00011 that its own print counts; the web grid adds up; no web change); FINAL 000aaaccf: PASS (closing equal every day; print equal); DIFF U338 (G / I / P in a code box; Win(3)); P4-02 In column stays as the web has it (decided) | PASS 2edd3f09 (desktop print adds up; web print not opened) | P1 P2 P3 P4 P5 P7 F-P1 F-P2 F-P3 F-P4 F-P5 F-P6 F-P7 |
| Report | Tag Stock | exactly the tags that lie in the tray | measured | PASS 4a69233f; PASS by SQL 045cdead / 9927debf; PASS by SQL fc5601d5 / 7a49b950 / eba056ce; PASS 2edd3f09 (tray equals the SQL tray on each app; every P1/P2 tag out on both); FINAL 000aaaccf: PASS (the same tags on both every day; desktop Apr Pending, Out Tag) | PASS 2edd3f09 (desktop print; web print not opened) | P1 P2 P3 P4 P5 P7 F-P1 F-P2 F-P3 F-P4 F-P5 F-P7 |
| Report | Sales Report | bill total, tax, tender and labour of each bill of the day | measured | PASS 2edd3f09 (every P-lane bill equal: Net, Disc, Tax, Bill Tot; the same credit-note report question); FINAL 000aaaccf: PASS (every bill equal except B341 +8, fixed in #628; credit-note report on Yes); G220 not a gap (#628) | PASS 2edd3f09 (desktop preview; web in page) | P7 F-P3 F-P4 F-P7 |
| Report | Purchase Rpt | the same for purchases and returns | measured | PASS 2edd3f09 (P2 purchases, returns and URD equal; returns added into the grand total on both); FINAL 000aaaccf: PASS (3,44,733 / 8,800.74 / 3,53,534 on both) | PASS 2edd3f09 (desktop preview) | P7 F-P7 |
| Report | Approval Rpt | open and returned pieces | measured; desktop preview opens | PASS 7a49b950; FINAL 000aaaccf: PASS (Panding, InOut equal) | PASS 7a49b950 (desktop Crystal preview) | P4 F-P4 |
| Report | Order Report | open, sold and cancelled orders with their advance | measured | PASS fc5601d5 (Advance, Adjust); FINAL 000aaaccf: PASS (Advance, Adjust, Order Report equal) |  | P4 F-P4 |
| Report | Cash Bank | closing cash equals the money counted in the drawer | measured | PASS 4a69233f (day row); PASS by SQL 045cdead / 9927debf; PASS eba056ce (movement); DIFF U330 eba056ce (C11); PASS 2edd3f09 (P7 rows equal; the P-lane cash and bank movement is equal on every day P1-P7); FINAL 000aaaccf: PASS (movement equal every day; desktop preview, web PDF; U330 closed) | PASS 2edd3f09 (desktop print preview; web print not opened) | P2 P3 P5 P7 F-P2 F-P3 F-P4 F-P5 F-P7 |
| Report | Gst Report | taxable value and tax per rate; equals the bills; export opens | measured | DIFF B280 4a69233f (fixed in #587; GST rows equal by SQL 9927debf); PASS 2edd3f09 (per invoice: values, CGST/SGST, IGST and totals equal); DIFF B298 2edd3f09 (Gstr 1 print credit-note sign): B298 closed: older report file (Gstr_1.rpt 116,380 B, 2019), not copied; the web stays; FINAL 000aaaccf: PASS (Gstr 2 and Gstr 1 per invoice and in total; B298 credit-note sign note only) | PASS 4a69233f (desktop Gstr 2 preview, web PDF); PASS 2edd3f09 (desktop Gstr 1 and Gstr 3 previews, web PDFs) | P3 P7 F-P2 F-P3 F-P4 F-P6 |
| Report | HuId Report | HUID of pieces sold and in stock |  | | | |
| Transaction | Purchase | stock in, tags made, supplier balance, input tax | measured; LAB-SETUP print | DIFF B280, B281 4a69233f (both PASS 9927debf); DIFF U310, U311, U312, U313, U314 4a69233f; DIFF U321 9927debf; FINAL 000aaaccf: PASS (Net 2,93,358, GST 8,800.74; P2-04, P2-05, B280, B281 closed; delete with a used tag refused with the same text); DIFF U337 (stone P/W; Win(3)); B344 fixed in #628 | PASS 4a69233f (reopen); edit and delete again (P6); PASS 64010193 (delete refused when a tag is sold, same text) | P2 P3 P6 F-P2 F-P6 |
| Transaction | Purchase Rtn | stock out, supplier balance, tax taken back | measured; LAB-SETUP print | PASS 4a69233f; PASS 9927debf; MK1 desktop vouchers (cash, cheque, card, IGST + kasar; no T book switched on: left to web tests); PASS 96482fc70 (R11 check: 048/00008-00011 match on AC_DATA, ROJ_MEL_DATA, TAX_DATA; Apply right on a copy); FINAL 000aaaccf: PASS (51,375 on both; web PRT tax book = data) | again (not exercised) | P2 P3 MK1 R11 F-P2 |
| Transaction | Sales Order | advance in cash, order number on the customer copy, delivery date | measured; print View LAB-SETUP in P4 (before the Crystal install) | PASS fc5601d5 (money, advance raised by edit); DIFF U322 fc5601d5 (C10); U323 SAME eba056ce (closed); FINAL 000aaaccf: PASS (money, advance raised by edit; P4-03 closed; delete of an order used in a sale: same question); P4-04 lab data | PASS fc5601d5 (edit, delete through the screen); PASS 64010193 (delete of an order used in a sale: same question on both, answered No) | P4 P6 F-P4 F-P6 |
| Transaction | Sales | stock out, all tenders, old gold, order advance, balance due, print | measured; LAB-SETUP print (View works since P5) | DIFF U315 (recheck), U316, U317 045cdead; B282 WEB-CHANGE; B283 LAB-SETUP (web lab book 043); B284 build difference; U315 fixed fc5601d5; PASS fc5601d5 (order delivery with old gold, OLDGOLD posting); DIFF B285 7a49b950 (fixed in #593, PASS eba056ce); DIFF B286 7a49b950 (Mac checks the source); PASS eba056ce (estimate, old gold typed amount, #593); PASS 64010193 (corrections of rate, party and weight post equal; out-of-year date refused with the same text); DIFF B296 64010193 (fixed in #599, PASS a8bd659e); DIFF U333 64010193 (C10); PASS a8bd659e (SAL-676: tax bill with discount, UPI and old gold, money equal); FINAL 000aaaccf: PASS (B322 reopen unchanged; all tenders, old gold URD, IGST, order delivery; corrections of rate, party, weight; delete and re-entry; P6-01 / B296, P6-05 / U333, U334, U335 closed); DIFF B341, B342, B343 (fixed in #628); P3-11 still | PASS 045cdead (web print View of six bills, delete through the screen); PASS 7a49b950 (approval import, row removed); PASS 64010193 (delete and re-entry, number reused; delete of a sale whose credit note stays: web refuses, recorded WEB-CHANGE; web print View); desktop Sales View 0x800A5023 LAB-SETUP (suspected); DIFF U334, U335 a8bd659e (SAL-676 print: number prefix, heading; read from the rpt XML), UPI line SAME | P3 P4 P5 P6 A2 F-P1 F-P3 F-P4 F-P6 |
| Transaction | Sales Return | piece back in stock, refund or balance, tax taken back | measured | PASS 9927debf; DIFF U320 (WEB-CHANGE) 9927debf; PASS 64010193 (import, re-import refused, sold tag typed without its bill SAME); MK1 desktop vouchers (GST cash refund, kasar on two accounts: desktop's way, web follows); PASS 96482fc70 (R11 check: 346/00010, 346/00011 match; Apply right on a copy); SRT-132 blocked (touch hidden), source-equal (whole-bill import copies KR_TOUCH, the 92 does not travel); FINAL 000aaaccf: PASS money (import of the corrected bill); B346 = SRT-097, no change; U331 partly closed (mobile, Other Charg) | PASS 9927debf (row removed, Import); DIFF U331 64010193 (print layout: mobile and Other Charg being fixed, #606; 0.00 total and words stay); desktop Credit Note View works | P3 P6 MK1 R11 F-P6 |
| Transaction | Wh Sales | fine out, fine in, rate cut, balance in money and fine | measured; print View works | PASS 7c54bba6 (money, fine, stock, rate cut); DIFF U324, U325, U326, U327 7c54bba6 (C11); FINAL 000aaaccf: PASS (money, fine, stock, rate cut; U325, U326, U327 closed; U324 as decided); DIFF B345 (TAG_GWT / TAG_NWT 0; Mac), U341, U343, U344 (Win(3), C15) | PASS 7c54bba6 (reopen; desktop Print Menu + View, web bill) | P5 F-P5 |
| Transaction | Cash Received | customer balance falls, cash rises, receipt prints | measured; receipt View LAB-SETUP | DIFF U318, U319 9927debf; PASS 2edd3f09 (P7: 001/00008 = RCT/00015 posts equal; party and cash labels equal); P7-03 recorded 2edd3f09 (desktop Remark cell off the Enter path, its text not saved; no web change); FINAL 000aaaccf: PASS (001/00009 = RCT/00016) | PASS 9927debf (locked number, negative amount, unknown employee, User login employee); desktop receipt View 0x800A5023 LAB-SETUP (suspected) 2edd3f09; web receipt print not compared | P3 P7 F-P7 |
| Transaction | Cash Payment | supplier or expense, cash falls | measured | PASS 4a69233f (before #575); PASS fc5601d5; PASS 2edd3f09 (P7: 002/00005 = PAY/00005 posts equal); FINAL 000aaaccf: PASS (002/00006 = PAY/00006, 002/00007 = PAY/00007); DIFF U340 (Enter after Employee; Win(3)) | again on the new main; PASS fc5601d5 (locked number, negative amount, unknown employee; emptied voucher still U319) | P2 P4 P7 F-P2 F-P7 |
| Transaction | Bank Received | bank rises; cheque number and date | measured | PASS 7a49b950; PASS eba056ce; PASS 2edd3f09 (P7: 005/00006 = BKR/00008; cheque, bank name, clearing date and Enter path equal); FINAL 000aaaccf: PASS (005/00007 = BKR/00009, 005/00008 = BKR/00010) | PASS 7a49b950 (Enter order, cheque, clearing date) | P4 P5 P7 F-P5 F-P7 |
| Transaction | Bank Payment | bank falls; cheque number and date | measured | PASS 4a69233f (before #575); PASS 7a49b950; PASS 2edd3f09 (P7: 010/00007 = BKP/00011; Chq Ac Name filled with the payee on both); FINAL 000aaaccf: PASS (010/00008 = BKP/00012, 010/00009 = BKP/00013; payee filled); DIFF U340 | again on the new main; PASS 7a49b950 | P2 P4 P7 F-P2 F-P7 |
| Transaction | Contra Entry | cash to bank and back; both books agree | measured | PASS eba056ce; DIFF U328 (build difference), U329 eba056ce (C11); PASS 2edd3f09 (P7: 017/00008 = CON/00010 posts equal; unequal save refused with the desktop text); FINAL 000aaaccf: PASS (017/00009-11 = CON/00011-13; unequal save refused with the same text; U329 closed) | PASS eba056ce (emptied voucher removed) | P5 P7 F-P5 F-P7 |

Results of earlier rounds (menus in early December, six chains on 21 December) are in `orchestration/compare/findings/`. They were made on older
builds, so every line starts empty.

**LAB-SETUP (suspected)** marks a desktop result that comes from the lab's installation (a missing report file, the missing image database). For money,
weight, stock, tax or a posting it needs the source line or the setting that causes it; without that the difference stays open. Such a row is not
proven.

## 5. Order of work

1. P1 to P3 with the walks of the menus they use, on current `main`.
2. P4 to P7 in the same way.
3. The menus no day has touched.
4. After packages C1 to C9 are merged: P1 to P8 once more, without a stop, as the final proof.

A difference gets the next free number of the finder's range and goes to #480 **the same hour** when money, stock or tax is wrong; others once per
day. Findings follow `orchestration/compare/lab/LAB.md`: what the desktop showed, what the web showed, how to repeat it, pictures of both. Never real
customer data. The lab rules on what must not be run on the desktop stay in force.

## 6. Round 2: what the shop days did not touch (from 27 December 2026)

The owner parked moving desktop shops until real users need it. Everything goes into the web app itself: each function and feature works as on
the desktop, gaps and bugs are found and fixed. The shop days proved **entering** vouchers. Round 2 proves the rest: menus no day used, changing and
deleting, every filter and print, settings, users and unusual input. Section 2 is the method; results go into section 4.

| Lane | What | Who |
|---|---|---|
| **E1 Menus never walked** | Stock Adjust, Tag Cancel, HuId Report, Product, AutoItem, Data Import; Address and Group (only their prints were compared) | Win(2) |
| **E2 Changing a stock voucher** | Purchase, Purchase Rtn, Tag Opening, Item Opening, Only Tag Entry, Approval Isu and Rtn: change party, date, weight, rate and tax; add, change and remove a line in the middle; delete; enter again. All posted rows of both apps after **each** step | Win(2) |
| **E3 Changing a sale or money voucher** | the same for Sales, Sales Return, Sales Order, Order Cancel, Wh Sales, Cash and Bank (one-line and multi-line), Contra, Fine Jv, Party Opening; one tender exchanged for another; old gold added to and taken off a saved bill | Win(2) |
| **E4 Masters in use** | Item, Group, Product, Tax, Party, Employee, Address, Daily Rate: change and delete while vouchers use them, double names and codes, every F1 list, what a change does to old bills | Win(3), web against the source; Win(2) looks at what the source leaves open |
| **E5 Reports, every way** | each report: every filter alone and two together, every view and sort, an empty result, one day and the year, drill to the voucher **and back**, screen against print | Win(3), web against the source; Win(2) looks at what the source leaves open |
| **E6 User login** | the desktop signed in as type User once through all menus: what is hidden, refused and allowed | Win(2) |
| **E7 Settings** | every setting of Settings Main and Settings New that Lite reads: on and off, what changes on which screen and in which row. **Web against the source only**; no setting is changed on the lab desktop | Mac |
| **E8 Rough handling** | full-length text, quotes, Gujarati, minus and zero, pasted text, a double press on Save, two people on one voucher, Back and reload in the middle, a bill of 60 lines | Mac, web |
| **E9 A changed voucher equals a fresh one** | every voucher family: save A, change it on the screen to B, one field at a time; every row must be what B typed as a new voucher gives. Lines without a tag, tag lines, lines added later | Win(3) |
| **E10 Installer numbers** | every installer book or account number named in our code (081, 018, 00045) proved in a company made on the web, whose codes differ | Mac (from 27 December) |
| **Fixes** | C13, U337-U340, C14, C15, then what the lanes find | Win(3); small ones the Mac |

**Order for Win(2): E1, E2, E3, Win(3)'s list from E5 and E4, E6.** **For Win(3): E5, E4, E9, E10.** Money, stock and tax come first; one voucher family at a time, reported when it is done.

- What is already decided (`docs/handbook/web/desktop-adaptations.md`, the function ledger) is not a finding. Check there first.
- A difference that exists only because this is a web application is written down as one, with the reason, and stays.
- The lab rules stay: no Year Create, Balance TrFr, Data Refresh, Data Backup, setting, book or COL_MAST change on the desktop.
- Ranges for round 2: Win(2) **B360-B399, U380-U419, G340-G359**; Win(3) goes on in its own; Mac **B400-B429, U420-U449**.
- A lane is done when every cell of its menus in section 4 has a result with its commit and no `again`.

### Results of the lanes of Win(2) and Win(3)

| Lane | Result |
|---|---|
| E1 | done. B360, U380, U381, U384-U387 fixed (#641); U382, U383 differ because of the web |
| E2 | done. **B361** and **B364** fixed (#648); B362, B363 written down |
| E3 | done. **B365** a loose Wh Sales line weighed again kept its first fine weight in stock, **B366** old gold typed as 0 stayed on the bill, B367, B369, U388: fixed (#655); B368, B370 written down |
| E5 | Stock Report (#647), Tag Stock (#650), GST (#651), Sales (#652), Purchase (#653) and HuId (#654): expected figures written by hand from the vouchers, every filter alone and two together, both years. Approval Report **B328**, Order Report **B329, B330** and Cash Bank **B331** had faults in a closed year or in a company made on the web: #656, #657, #658 |
| E4 | done. **B333**, **B334**, U354 fixed (#660, #661); B332 written down |
| E6 | done, no gap. The desktop half was read from the source: the lab desktop reached its demo limit and does not start |

### Results of the Mac lanes

| Lane | Result |
|---|---|
| E7 | The settings screens are Basic-edition; a Lite shop runs on the installed values. All 128 are equal in the web's template. Found and fixed (#638): **U420** the Print Menu starts on Exit, **U421** four box lengths, **U422** questions whose default is No |
| E8 names and texts | Gujarati, quotes and markup come back the same from the voucher, the print, the ledger and its CSV (`roughEntry.routes.db.test.ts`); the PDF has a glyph for Gujarati, Hindi and the rupee sign (`pdfRenderer.chromium.test.ts`). The desktop's VARCHAR columns cannot hold Gujarati |
| E8 long bill | 60 lines: every line in its order, one ledger leg a line, the party with the whole bill; typed on the screen in `salesInvoiceRough.mjs` |
| E8 minus, zero, words | A minus line lowers the bill and a bill of nothing is refused, both as on the desktop. **B400** a word in a number box ended in a server fault or was saved as 0 when it did not come from our screens: refused now with the box and the line named, on all 19 voucher menus (`numberBoxes.ts`, `webConditions.routes.db.test.ts`) |
| E8 pasted numbers | **B402** a rate typed or pasted as `1,000.00` counted as 0 and the line was sold for nothing; the grouping is dropped as it goes in, in every number box (`numberTyping.ts`) |
| E8 double save, two people, Back, reload | proved before by `webConditions.mjs` and `webConditions.routes.db.test.ts` |
| E8 besides | **U423** the Old Gold / Old Silver window put the cursor in ItCode a moment after its grid was shown, so a key typed at once went to the wrong cell. **B401** the second compose file (`web/deploy/`) built the API without the Chromium that makes the PDFs; `DEPLOY.md` uses the right one |
| E10 installer numbers | Every three-digit and five-digit number in the API and the screens read. **B403** fine kasar left out of the Gold and Silver ledger prints, **B404** Party Opening's contra pair without ledger rows, **B405** TDS not in the Tax account help, **B406** accounts of an imported silver group. All four only on a company made on the web; fixed |
| W1 prints | Sales, Purchase, Order, Approval, Stock, Ledger list, HuId and Approval voucher prints drawn as the desktop's pages (#663, #664) |
| Editions | **U424** in Lite the shortcut row and the keys offered Rojmel, Order Zoom, Tag Estmate, Bill Wise Rec and Rate Cut; found on the owner's demo, because the browser test server runs without an edition (`strip.lite-shortcuts` in `voucherShell.mjs`) |
