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
| Company | User Create | log in as that user: the menus and buttons a User has, and what only an Admin may open | measured | PASS 4a69233f; FINAL 000aaaccf: PASS (same Enter order, `User Are Created.`; web F1USER: old-date rate and unchanged re-save allowed) | DIFF P1-05 (web change, decided: administrators only) 4a69233f; desktop login as the user not run (needs a restart); PASS 64010193 (P1USER on the web: old-date Daily Rate saved, sale re-saved unchanged; rights texts unchanged); R2 3c050095 (E6): PASS as F1USER on the web (49 of 49 pages open, only User Create refused, decided P1-05; Party save, edit, delete; old-date Cash Received save, edit, View, delete); U393 (Backup note wording for a User) fixed in #664; desktop login as User BLOCKED (the lab desktop does not start since 27 Dec, the vendor's demo limit; the owner decides): desktop half from the source, every Lite menu open with USER_SET Y, no old-date rule by user type | P1 P6 F-P1 F-P6; R2-E6 |
| Company | Data Refresh | the check finds nothing on a clean day; a report read before and after is equal | web only; lab year as stored: R10 match except build/older-build items; R11 Apply/Undo on an isolated copy | DIFF B289, B290, B291, B292, B293 64010193 (R8 check gates, fixed in #604); DIFF B294 (low), B295 64010193 (R9; B295 fixed in #604); PASS 045ea6c10 (R10 on #604: Purchase Rtn, Sales Return, Order Cancel, Party Opening match except 2020-build and July 2025 day-book AC_NAME items); PASS 96482fc70 (R11 on #608 with the MK1 desktop vouchers: Purchase Rtn 10/1/0/0, Sales Return 12/6/0/0, Order Cancel 7/0/1/0, every MK1 voucher matches); PASS 2edd3f09 (P7 web check on tenant default: every P7 voucher matches; no Apply); FINAL 000aaaccf: PASS (web Account preview on tenant default, no Apply: every F3 voucher matches; 346/00004 unverified like the other credit notes; F-P8 copy: Party Opening 41 match in 2027-28, stale after an old-year edit = B326) | check only on R8-R10; PASS 96482fc70 (R11 on a copy: Apply changed only the predicted rows plus 081/00008, after Apply 11/11, 18/18, 8/8 match; Undo exact over 20 tables; authority gates refuse before any write); DIFF B297 96482fc70 (half-saved 081/00008 repaired: decided warned, not refused; warning on #608, look once on main); Wh Sales Return check-only (no `WH RTN` book); 020/00001 lab half-save, not a parity sample; PASS 2edd3f09 (R12: B297 warning shown on 081/00008 and 020/00001, Next23 as stored, preview only; B297 closed) | R8 R9 R10 R11 R12 (lab year Next23) P7 F-P7 F-P8 (copy) |
| Company | Data Backup | the file restores into an empty company with the same totals | web only | DIFF B274 a954e335; PASS 2901bbe7 (154 MiB); PASS 46937215 (1 GB); DIFF B299 (B3-01..B3-07) 46937215; PASS 7c54bba6 (1 GB, visible Chrome; B299 closed for memory, cuts and restore); DIFF B288 7c54bba6 (private window, C11); FINAL 000aaaccf: not run on the F-P7 day (rule): covered by B1-B4 | PASS 46937215 (network cuts: clear message or re-send, retry works); opens for a User login 4a69233f; PASS 7c54bba6 (end-of-download cut, cuts while sending, silent drop, tab and window close); not run on the P7 day (rule): covered by B1-B4 on copies | B1 B2 B3 B4 (copies) |
| ExtraTran | Approval Isu | tag leaves stock, shows in Approval Rpt and Tag Stock | measured | PASS 7a49b950; DIFF B285 7a49b950 (fixed in #593, PASS eba056ce); FINAL 000aaaccf: PASS (3 tags, rate filled on both; delete after a return refused with the same text); R2 e00107aa: PASS; R2 86016661 (LB): PASS stock entry time | again (edit and delete not exercised); PASS 64010193 (delete after a return refused before the question, same text); R2 e00107aa: PASS every change, delete and re-entry (only the KR_NET_WT carried from B361); R2 6f702a0c (W2b): voucher print PASS U389 (zero Rate / Item Amt `-`), columns and totals SAME; DIFF U399b (STONE row printed under the line), U403 (frame and footer), U397; R2 2efb2320 (W5): voucher print PASS U399b (no STONE row), U403 (frame, cells, footer), U397; R2 0db5fc32 (W6): PASS U408 (party and company lines print ` , ` with no address, as the desktop); see WIN2-ROUND2-3 | P4 P6 F-P4 F-P6; R2-E2 LB W2b W5 W6 |
| ExtraTran | Approval Rtn | tag is back and can be sold; part return asks first | measured | PASS 7a49b950 (imported Net equal row by row); PASS 64010193 (closed issue: only open issues listed); DIFF U332 64010193 (Esc focus; being fixed, #606); FINAL 000aaaccf: PASS (import No, pick from help); U332 closed; R2 e00107aa: PASS; R2 86016661 (LB): PASS stock entry time | PASS 7a49b950 (import all, saved unwalked); R2 e00107aa: PASS date, line added, delete, re-entry; DIFF B363 (WEB-CHANGE: the web reopens the issue line); whole return deleted: the issue line opens again on both (E3) | P4 P6 F-P4 F-P7; R2-E2 R2-E3 LB |
| ExtraTran | Fine Jv Entry | fine balance of both parties; Ledger Report in fine | measured | PASS eba056ce; DIFF U328 eba056ce (build difference, web stays); FINAL 000aaaccf: PASS (gold and silver, rows equal; Print Menu after save; P5-05 label recorded); R2 e00107aa: PASS | PASS eba056ce (reopen merge, emptied voucher removed); R2 e00107aa: PASS every change, delete, re-entry; B368 as Contra | P5 F-P5; R2-E3 |
| Master | Party | the new party is found on every voucher; its mobile and GST print | measured; LAB-SETUP print | PASS 4a69233f; FINAL 000aaaccf: PASS (45-box Enter order identical; blank save text equal) | PASS 4a69233f (delete; as User save, edit, delete, print on the web); print: MPA-055 closed a8bd659e (no desktop layout on this install: .NET Crystal engine missing, AcMast.rpt absent, LAB-SETUP; web print captured); DIFF U336 a8bd659e (web panel vs print) | P1 A2 F-P1 |
| Master | Address | the address book entry and its labels | print only; LAB-SETUP print | R2 86016661: PASS (21-box Enter order, refusal texts, save, F1 help, reopen); DIFF U387 (State spelling; fixed in #641) | print: MAD-026 closed a8bd659e (no desktop layout on this install: .NET Crystal engine missing, PartyMast.rpt absent, LAB-SETUP; web print captured); DIFF U336 a8bd659e; R2 86016661: PASS (edit, delete, as F1USER on the web; desktop print LAB-SETUP before the Crystal install) | A2; R2-E1 |
| Master | Product | the item list and tag numbers that depend on it | measured | R2 86016661: PASS (Enter order, five refusal texts, save, list, reopen; PRODUCT_MAST equal) | R2 86016661: PASS (edit; delete of a used product refused with the same text; unused deleted; Print does nothing on both) | R2-E1 |
| Master | Group | grouping in Stock Report and Item | print only; LAB-SETUP print | R2 86016661: PASS (Enter order, helps, four refusal texts, save; GROUP_MAST equal) | print: MGR-027 closed a8bd659e (no desktop layout on this install: .NET Crystal engine missing, GroupMast.rpt absent, LAB-SETUP; web print captured); DIFF U336 a8bd659e (Type `Gold` vs `G`); R2 86016661: PASS (Hsn edit reaches the item; used group refused; delete as F1USER on the web; desktop print LAB-SETUP before the Crystal install) | A2; R2-E1 |
| Master | Item | rate, tax, labour type and stock type fill on Purchase, Sales and Tag Opening | measured | DIFF B273 4a69233f; FINAL 000aaaccf: PASS (B273 closed; edit after save) | again (only save exercised) | P1 F-P1 |
| Master | AutoItem | items it creates can be bought, tagged and sold | measured | R2 86016661: PASS (group help, grid, Y/N refusal, MinStk, save; ITEM_MAST equal) | R2 86016661: PASS (the new item taken on Tag Opening on both) | R2-E1 |
| Master | Employee | picked on a bill; totals per employee in Sales Report | measured; LAB-SETUP print | PASS 4a69233f; FINAL 000aaaccf: PASS (blank name text: web asks, desktop lab blank-named 005 = data) | PASS 4a69233f (blank save text); print: MEM-024 closed a8bd659e (no desktop layout on this install: .NET Crystal engine missing, EmpMast.rpt absent, LAB-SETUP; web print captured); DIFF U336 a8bd659e (column order) | P1 A2 F-P1 |
| Master | Tax | the rate on a bill, its ledger account and Gst Report | measured; LAB-SETUP print | PASS 4a69233f (desktop drops the last-row Tax %, recorded adaptation); FINAL 000aaaccf: PASS | again (not exercised); print: MTX-022 closed a8bd659e (no desktop layout on this install: .NET Crystal engine missing, TaxMast.rpt absent, LAB-SETUP; web print captured) | P1 A2 F-P1 |
| Master | Party Opening | balance on the voucher screens and first line of the ledger, money and fine | measured | PASS 4a69233f; FINAL 000aaaccf: PASS (AC_DATA equal incl. LEDR_KEY suffixes; reopen); R2 e00107aa: PASS | PASS 4a69233f (reopen); R2 e00107aa: PASS row date, weight, amount, sign, row added, blank refused (same text), delete, re-entry; Ctrl+D asks first now (#655) | P1 F-P1; R2-E3 |
| Master | Item Opening | Stock Report opening and the item stock label on Sales | measured | PASS 4a69233f; FINAL 000aaaccf: PASS (Fine 19.320, NetAmt 1,15,920 on both); R2 e00107aa: PASS (ITM_OPBL and MAIN_STOCK equal) | again (not exercised); R2 e00107aa: PASS weight, rate, line changed, line emptied; delete question equal (answered No) | P1 F-P1; R2-E2 |
| Master | Tag Opening | the tag prints, shows in Tag Stock and sells with its own figures | measured; LAB-SETUP print | DIFF U305, U306, G301 4a69233f; FINAL 000aaaccf: DIFF B340 (stone typed by its Weight dropped on save: fixed in #625), U337 (Win(3)); U305 closed, U306 closed for a new row; desktop label View works; R2 4faae8b2: PASS new voucher; DIFF U386 (Enter after HuWt; fixed in #641, closed on e00107aa); R2 86016661 (LB): PASS B340 (stone by Weight kept and corrected on both) and stock entry time | PASS 4a69233f (web edit and reload); desktop photo not run (NextImage missing); R2 4faae8b2 / e00107aa: DIFF B361 (saved tag weighed again kept its KR_NET_WT; fixed in #648), B364 (tag number given twice; fixed in #648); PASS date, labour, lines, web delete and re-entry; R2 3c050095: B361 PASS on both | P1 P2 F-P1; R2-E1 R2-E2 LB W1 |
| Other | Daily Rate | the new rate fills on Sales, Order and Tag prices the same day | measured | DIFF U307 4a69233f; DIFF B282 (WEB-CHANGE) 045cdead; PASS fc5601d5 (U307 gone); DIFF B285 fc5601d5 (fixed in #593); PASS 7c54bba6 / eba056ce (fills on Sales); PASS 2edd3f09 (P7: 22/12 rate 62,000 / 75,000, the same group grid, `Data Are Saved.` on both); FINAL 000aaaccf: PASS (U307 gone; rates of 23/12 to 29/12 equal; fills on Sales and Approval Isu from the bill date; Sales Order not filled on either) | again (old-date rule: P6); PASS 64010193 (old-date rule: a web User saves an old-date rate; the desktop has no rule by user type, by source; desktop User login not run) | P1 P4 P5 P6 P7 F-P1 F-P3 F-P4 F-P5 F-P6 F-P7 |
| Other | Only Tag Entry | loose stock goes down, tag stock goes up by the same weight | measured | PASS 4a69233f (U305 still); FINAL 000aaaccf: PASS (loose -2 / 14.500, two tags +, equal; web OP_STK Y still); R2 e00107aa: PASS; R2 86016661 (LB): PASS stock entry time | again (not exercised); R2 e00107aa: DIFF B361 (also the loose stock-out row; fixed in #648); PASS date, labour, lines, web delete and re-entry | P2 F-P2; R2-E2 LB |
| Other | Tag Cancel | the tag cannot be sold; loose stock is right again | measured; desktop View LAB-SETUP (TagCanBill.rpt) | R2 86016661: PASS posting (save, weight edit, delete equal); DIFF U384, U385 (fixed in #641); U380-U382 also here; R2 86016661 (LB): PASS stock entry time | R2 86016661: PASS (GrWt 5 to 4.5, delete; delete as F1USER on the web) | R2-E1 LB |
| Other | Tag Print | the label shows the figures of the tag; the number of labels asked for | measured; LAB-SETUP print | PASS 4a69233f; FINAL 000aaaccf: PASS (same 2 tags and lines); DIFF U339 (stone amount `SN / 1500`; Win(3)) | PASS 4a69233f (web label preview) | P2 F-P2 |
| Other | Stock Adjust | weight change shows in Stock Report and Tag Stock | measured; desktop View LAB-SETUP (0x800A5036) | R2 86016661: PASS posting (save, unchanged re-save, sign flip, delete: BAR_CAN_DATA/DETL, MAIN_STOCK, DELETE_DATA equal; same refusal texts); DIFF B360 (row after a tag row starts `+`), U380, U381 (fixed in #641), U382, U383 (WEB-CHANGE); R2 86016661 (LB): PASS stock entry time (#624) | R2 86016661: PASS (sign flip, delete; delete as F1USER on the web) | R2-E1 LB |
| Other | Order Cancel | the advance goes back; the order is closed in Order Report | measured | PASS fc5601d5; MK1 desktop vouchers (bank refund 081/00007; two orders in one voucher: desktop primary-key fault, half-saved 081/00008, not copied); PASS 96482fc70 (R11 check: 081/00007 matches incl. the bank day-book row; Apply right on a copy); FINAL 000aaaccf: PASS (Adj 5,000, kasar 200, paid 4,800; Print Menu = desktop); R2 e00107aa: PASS | PASS fc5601d5 (Print Menu = desktop); DIFF B297 96482fc70 (Apply repairs the half-saved 081/00008: decided warned, not refused); R2 e00107aa: PASS kasar, date, delete, re-entry; B370 recorded | P4 MK1 R11 F-P4; R2-E3 |
| Other | Data Import | an imported party and item can be used at once | screen only (rule: no import on the lab desktop) | R2 86016661: PASS screen (shown only after Ctrl+O, Esc closes on both); import not run by rule (M1 / B2 proved it) | - | R2-E1 (screen) |
| Report | Ledger Report | every voucher of the day, running balance, drill to the voucher and back | measured | PASS 4a69233f; PASS by SQL 045cdead / 9927debf; PASS by SQL fc5601d5 / 7a49b950; PASS eba056ce (list and party detail in money and fine); PASS 2edd3f09 (P1 RAMESH: the same 5,000 movement; party list equal except recorded desktop-only vouchers); FINAL 000aaaccf: PASS (list and detail in money and fine row by row; drill to the voucher on both; desktop print with gold and silver, web PDF); DIFF U342 (Exit from the drilled voucher; Win(3), C15) | again (drill to the voucher not exercised); PASS 2edd3f09 (drill from the list by double click on both; desktop print; the drill to the voucher and back still not done); R2 e961c1ff: print layout SAME; DIFF U389 (zero `0.00` vs `-`); no address line on the web; R2 6f702a0c (W2b): list print PASS U389 (zero `-` on lines and totals); columns, order and grouping SAME; DIFF U400 (company and title only on page 1), U397, U401 (colours and rules), U406 (silver weight on a line 2 decimals); no address = lab data; R2 2efb2320 (W5): list print PASS U400 (heading on every page), U397, U401, U406 (`0.50` / `1.00` on lines, `1.500` in totals), one Grand Total on the last page; account print, answer No (AcLedger): PASS, 3 pages; answer Yes (with gold and silver): printed, no desktop picture (see below); open: U389 zero format of group / grand totals on the desktop | P1 P2 P3 P4 P5 P7 F-P1 F-P2 F-P3 F-P4 F-P5 F-P7; W1 W2b W5 |
| Report | Stock Report | opening + in - out = closing for each item touched | measured | PASS 4a69233f; PASS by SQL 045cdead / 9927debf; PASS by SQL fc5601d5 / 7a49b950 / eba056ce; PASS 2edd3f09 (P1GLD adds up once the desktop-only vouchers are set aside); P7-02 recorded 2edd3f09 (desktop Item grid leaves out 346/00011 that its own print counts; the web grid adds up; no web change); FINAL 000aaaccf: PASS (closing equal every day; print equal); DIFF U338 (G / I / P in a code box; Win(3)); P4-02 In column stays as the web has it (decided) | PASS 2edd3f09 (desktop print adds up; web print not opened); R2 e961c1ff: print DIFF U390 (column order), U389; P7-02 still on the desktop; R2 6f702a0c (W2b): print PASS U390 (Code and Item Name last), PASS U389; DIFF U397, U401 (red total rule, rule under the main group); R2 2efb2320 (W5): Item print PASS U401 (red total rules, rule under the main group), U397, zeros as the desktop; Group, Product, Counter and Safe prints: printed, no desktop picture (see below) | P1 P2 P3 P4 P5 P7 F-P1 F-P2 F-P3 F-P4 F-P5 F-P6 F-P7; W1 W2b W5 |
| Report | Tag Stock | exactly the tags that lie in the tray | measured | PASS 4a69233f; PASS by SQL 045cdead / 9927debf; PASS by SQL fc5601d5 / 7a49b950 / eba056ce; PASS 2edd3f09 (tray equals the SQL tray on each app; every P1/P2 tag out on both); FINAL 000aaaccf: PASS (the same tags on both every day; desktop Apr Pending, Out Tag) | PASS 2edd3f09 (desktop print; web print not opened); R2 e961c1ff: print SAME; R2 6f702a0c (W2b): print content SAME; DIFF U401 (heading and total colours), U397; U404 no web change (the lab's TagStkRpt.rpt sums Tag Pcs; `unified/reports` authority); R2 2efb2320 (W5): print PASS U400, U401, U397, TagNo indent; U404 as decided; Summ Yes / No: printed, no desktop picture (see below) | P1 P2 P3 P4 P5 P7 F-P1 F-P2 F-P3 F-P4 F-P5 F-P7; W1 W2b W5 |
| Report | Sales Report | bill total, tax, tender and labour of each bill of the day | measured | PASS 2edd3f09 (every P-lane bill equal: Net, Disc, Tax, Bill Tot; the same credit-note report question); FINAL 000aaaccf: PASS (every bill equal except B341 +8, fixed in #628; credit-note report on Yes); G220 not a gap (#628) | PASS 2edd3f09 (desktop preview; web in page); R2 e961c1ff: print DIFF U391 (flat table, no company heading); amounts equal; R2 3e654f86 (W2): print DIFF U394 (Tag No `N` printed), U395 (number formats), U397 (page number place), U399 (long names smaller; doc); U396 closed (`unified/reports` authority); title, heading lines, grouping and colours SAME (U391 layout); R2 6f702a0c (W2b): credit notes = No lists only returns with given items, as the desktop (closed); R2 2efb2320 (W5): print PASS U394 (tag-less lines blank), U395 (number formats from the report file, W3 #668 / #670), U397; 2 and 3 pages: heading and page number on every page, one total on the last; U396, U399 as decided | P7 F-P3 F-P4 F-P7; W1 W2 W2b W5 |
| Report | Purchase Rpt | the same for purchases and returns | measured | PASS 2edd3f09 (P2 purchases, returns and URD equal; returns added into the grand total on both); FINAL 000aaaccf: PASS (3,44,733 / 8,800.74 / 3,53,534 on both) | PASS 2edd3f09 (desktop preview); R2 e961c1ff: print DIFF U391; R2 3e654f86 (W2): print DIFF U394, U395, U397; U398 closed (the lab's PurcReport.rpt is older; `unified/reports` authority); R2 2efb2320 (W5): print PASS U394, U395 (W3 #668 / #670), U397; 2 pages, one total on the last; U398 as decided | P7 F-P7; W1 W2 W5 |
| Report | Approval Rpt | open and returned pieces | measured; desktop preview opens | PASS 7a49b950; FINAL 000aaaccf: PASS (Panding, InOut equal) | PASS 7a49b950 (desktop Crystal preview); R2 e961c1ff: print DIFF G340 (bottom Print does nothing; PDF a generic export); desktop preview has no drill; zero cells per field (Win(3) questions a, b); R2 3e654f86 (W2): PASS G340; layout SAME (11 columns, party > voucher > lines > totals, zero cells); DIFF G341 (new page per party), U397; R2 2efb2320 (W5): Isu and InOut PASS G341 (one party a page, 13 pages), U397; `{@TagOth}` without comma as the desktop pictures (cause open, see below); Panding PASS to the file (no page break in its file) | P4 F-P4; W1 W2 W5 |
| Report | Order Report | open, sold and cancelled orders with their advance | measured | PASS fc5601d5 (Advance, Adjust); FINAL 000aaaccf: PASS (Advance, Adjust, Order Report equal) | R2 e961c1ff: print DIFF G340 (bottom Print does nothing); R2 3e654f86 (W2): PASS G340 (bottom Print opens the desktop-style print); headings, grouping, zeros and total SAME; DIFF U398b (navy Pcs, single rule), U397, U399; R2 2efb2320 (W5): print PASS U398b (black Pcs, one rule above `Total :` = the file; the desktop's second rule is its empty last order), U397; 2 pages, one total | P4 F-P4; W1 W2 W5 |
| Report | Cash Bank | closing cash equals the money counted in the drawer | measured | PASS 4a69233f (day row); PASS by SQL 045cdead / 9927debf; PASS eba056ce (movement); DIFF U330 eba056ce (C11); PASS 2edd3f09 (P7 rows equal; the P-lane cash and bank movement is equal on every day P1-P7); FINAL 000aaaccf: PASS (movement equal every day; desktop preview, web PDF; U330 closed) | PASS 2edd3f09 (desktop print preview; web print not opened); R2 e961c1ff: print DIFF U392 (title); R2 6f702a0c (W2b): print content equal; DIFF U402 (layout as AcLedger.rpt), U397 (no page number); U392 closed (the title is the sources'); R2 2efb2320 (W5): print PASS U402 (as AcLedger: account name alone, navy headings, no thousands commas), U397, U400; 3 pages, one Transaction Total | P2 P3 P5 P7 F-P2 F-P3 F-P4 F-P5 F-P7; W1 W2b W5 |
| Report | Gst Report | taxable value and tax per rate; equals the bills; export opens | measured | DIFF B280 4a69233f (fixed in #587; GST rows equal by SQL 9927debf); PASS 2edd3f09 (per invoice: values, CGST/SGST, IGST and totals equal); DIFF B298 2edd3f09 (Gstr 1 print credit-note sign): B298 closed: older report file (Gstr_1.rpt 116,380 B, 2019), not copied; the web stays; FINAL 000aaaccf: PASS (Gstr 2 and Gstr 1 per invoice and in total; B298 credit-note sign note only) | PASS 4a69233f (desktop Gstr 2 preview, web PDF); PASS 2edd3f09 (desktop Gstr 1 and Gstr 3 previews, web PDFs); R2 e961c1ff: Gstr 3 print SAME; R2 6f702a0c (W2b): Gstr 3 print content SAME; DIFF U402 (header block not ruled, totals inside the grid), U397 (no page number); R2 2efb2320 (W5): Gstr 3 print PASS U402 (ruled header block, totals outside the grid), U397, figures with commas as the desktop; R2 0db5fc32 (W6): PASS U409 (`Total Taxable Value` at full size in both tables); see WIN2-ROUND2-3 | P3 P7 F-P2 F-P3 F-P4 F-P6; W1 W2b W5 W6 |
| Report | HuId Report | HUID of pieces sold and in stock | measured; desktop print View works | R2 86016661: PASS (In Tag and Stock Tag With HuId: columns and totals equal; search, Tag No help, Cancel) | R2 86016661: PASS (print heading, groups and totals; Excel); R2 e961c1ff: print layout SAME; the desktop print counts a returned tag 2-4 times (desktop defect, not copied); Tab from Tag No goes to the grid (desktop); R2 6f702a0c (W2b): print PASS U389 (zero HuWt `-`), opens in its own window (#664); columns, colours and totals SAME; DIFF U397, U401 (rules); desktop doubled rows not copied; R2 2efb2320 (W5): print PASS U400, U401, U397, 2 pages, one total; R2 0db5fc32 (W6): PASS U407 (company line `<address> Ph-<phone>`, ` Ph-` also with no phone); open: HuId totals format on the desktop (see below) | R2-E1 W1 W2b W5 W6 |
| Transaction | Purchase | stock in, tags made, supplier balance, input tax | measured; LAB-SETUP print | DIFF B280, B281 4a69233f (both PASS 9927debf); DIFF U310, U311, U312, U313, U314 4a69233f; DIFF U321 9927debf; FINAL 000aaaccf: PASS (Net 2,93,358, GST 8,800.74; P2-04, P2-05, B280, B281 closed; delete with a used tag refused with the same text); DIFF U337 (stone P/W; Win(3)); B344 fixed in #628; R2 4faae8b2: PASS (new voucher equal on every table); R2 86016661 (LB): PASS stock entry time | PASS 4a69233f (reopen); edit and delete again (P6); PASS 64010193 (delete refused when a tag is sold, same text); R2 4faae8b2: PASS party, date, weight, rate, tax 3 % to 5 %, line changed and added, web delete and re-entry; DIFF B362 (middle line removed: desktop keeps its money; the web stays, U320 line) | P2 P3 P6 F-P2 F-P6; R2-E2 LB |
| Transaction | Purchase Rtn | stock out, supplier balance, tax taken back | measured; LAB-SETUP print | PASS 4a69233f; PASS 9927debf; MK1 desktop vouchers (cash, cheque, card, IGST + kasar; no T book switched on: left to web tests); PASS 96482fc70 (R11 check: 048/00008-00011 match on AC_DATA, ROJ_MEL_DATA, TAX_DATA; Apply right on a copy); FINAL 000aaaccf: PASS (51,375 on both; web PRT tax book = data); R2 4faae8b2: PASS (stone tag OTH_AMT 1,500 / 0.5 = build difference, PRT-038 stays); R2 86016661 (LB): PASS stock entry time | again (not exercised); R2 4faae8b2: PASS every change, delete and re-entry on both; B362 also here | P2 P3 MK1 R11 F-P2; R2-E2 LB |
| Transaction | Sales Order | advance in cash, order number on the customer copy, delivery date | measured; print View LAB-SETUP in P4 (before the Crystal install) | PASS fc5601d5 (money, advance raised by edit); DIFF U322 fc5601d5 (C10); U323 SAME eba056ce (closed); FINAL 000aaaccf: PASS (money, advance raised by edit; P4-03 closed; delete of an order used in a sale: same question); P4-04 lab data; R2 e00107aa: PASS | PASS fc5601d5 (edit, delete through the screen); PASS 64010193 (delete of an order used in a sale: same question on both, answered No); R2 e00107aa: PASS party, date, gross, advance raised, cash > card, delete, re-entry; DIFF B369 (line without item; fixed in #655); R2 3c050095: B369 PASS on both; B366 on a T book not testable in the lab (web tests) | P4 P6 F-P4 F-P6; R2-E3 W1 |
| Transaction | Sales | stock out, all tenders, old gold, order advance, balance due, print | measured; LAB-SETUP print (View works since P5) | DIFF U315 (recheck), U316, U317 045cdead; B282 WEB-CHANGE; B283 LAB-SETUP (web lab book 043); B284 build difference; U315 fixed fc5601d5; PASS fc5601d5 (order delivery with old gold, OLDGOLD posting); DIFF B285 7a49b950 (fixed in #593, PASS eba056ce); DIFF B286 7a49b950 (Mac checks the source); PASS eba056ce (estimate, old gold typed amount, #593); PASS 64010193 (corrections of rate, party and weight post equal; out-of-year date refused with the same text); DIFF B296 64010193 (fixed in #599, PASS a8bd659e); DIFF U333 64010193 (C10); PASS a8bd659e (SAL-676: tax bill with discount, UPI and old gold, money equal); FINAL 000aaaccf: PASS (B322 reopen unchanged; all tenders, old gold URD, IGST, order delivery; corrections of rate, party, weight; delete and re-entry; P6-01 / B296, P6-05 / U333, U334, U335 closed); DIFF B341, B342, B343 (fixed in #628); P3-11 still; R2 e00107aa: PASS; R2 86016661 (LB): PASS stock entry time | PASS 045cdead (web print View of six bills, delete through the screen); PASS 7a49b950 (approval import, row removed); PASS 64010193 (delete and re-entry, number reused; delete of a sale whose credit note stays: web refuses, recorded WEB-CHANGE; web print View); desktop Sales View 0x800A5023 LAB-SETUP (suspected); DIFF U334, U335 a8bd659e (SAL-676 print: number prefix, heading; read from the rpt XML), UPI line SAME; R2 e00107aa: PASS party, date, weight, rate, tax, lines, tenders cash > card > UPI > cheque > cash, old gold added, delete, re-entry; DIFF B366 (old gold typed 0; fixed in #655); R2 3c050095: B366 PASS for money, DIFF B371 (OLD_GL weight; Mac) | P3 P4 P5 P6 A2 F-P1 F-P3 F-P4 F-P6; R2-E3 LB W1 |
| Transaction | Sales Return | piece back in stock, refund or balance, tax taken back | measured | PASS 9927debf; DIFF U320 (WEB-CHANGE) 9927debf; PASS 64010193 (import, re-import refused, sold tag typed without its bill SAME); MK1 desktop vouchers (GST cash refund, kasar on two accounts: desktop's way, web follows); PASS 96482fc70 (R11 check: 346/00010, 346/00011 match; Apply right on a copy); SRT-132 blocked (touch hidden), source-equal (whole-bill import copies KR_TOUCH, the 92 does not travel); FINAL 000aaaccf: PASS money (import of the corrected bill); B346 = SRT-097, no change; U331 partly closed (mobile, Other Charg); R2 e00107aa: PASS (import); R2 86016661 (LB): PASS stock entry time | PASS 9927debf (row removed, Import); DIFF U331 64010193 (print layout: mobile and Other Charg being fixed, #606; 0.00 total and words stay); desktop Credit Note View works; R2 e00107aa: PASS weight, rate, tax, date, delete, re-entry; U320 and B346 as decided | P3 P6 MK1 R11 F-P6; R2-E3 LB |
| Transaction | Wh Sales | fine out, fine in, rate cut, balance in money and fine | measured; print View works | PASS 7c54bba6 (money, fine, stock, rate cut); DIFF U324, U325, U326, U327 7c54bba6 (C11); FINAL 000aaaccf: PASS (money, fine, stock, rate cut; U325, U326, U327 closed; U324 as decided); DIFF B345 (TAG_GWT / TAG_NWT 0; Mac), U341, U343, U344 (Win(3), C15); R2 e00107aa: PASS; R2 86016661 (LB): PASS stock entry time | PASS 7c54bba6 (reopen; desktop Print Menu + View, web bill); R2 e00107aa: PASS touch, party, date, delete, re-entry; DIFF B365 (re-weigh kept the first KR_FINE / TAG weights; fixed in #655); R2 3c050095: B365 PASS | P5 F-P5; R2-E3 LB W1 |
| Transaction | Cash Received | customer balance falls, cash rises, receipt prints | measured; receipt View LAB-SETUP | DIFF U318, U319 9927debf; PASS 2edd3f09 (P7: 001/00008 = RCT/00015 posts equal; party and cash labels equal); P7-03 recorded 2edd3f09 (desktop Remark cell off the Enter path, its text not saved; no web change); FINAL 000aaaccf: PASS (001/00009 = RCT/00016); R2 e00107aa: PASS; F1 list after #641 SAME | PASS 9927debf (locked number, negative amount, unknown employee, User login employee); desktop receipt View 0x800A5023 LAB-SETUP (suspected) 2edd3f09; web receipt print not compared; R2 e00107aa: PASS every change, delete, re-entry; DIFF B367 (cash CLR_DATE; fixed in #655), U388 (wording; fixed in #655); R2 3c050095: B367 PASS | P3 P7 F-P7; R2-E3 W1 |
| Transaction | Cash Payment | supplier or expense, cash falls | measured | PASS 4a69233f (before #575); PASS fc5601d5; PASS 2edd3f09 (P7: 002/00005 = PAY/00005 posts equal); FINAL 000aaaccf: PASS (002/00006 = PAY/00006, 002/00007 = PAY/00007); DIFF U340 (Enter after Employee; Win(3)); R2 e00107aa: PASS | again on the new main; PASS fc5601d5 (locked number, negative amount, unknown employee; emptied voucher still U319); R2 e00107aa: PASS every change, delete, re-entry; B367 as Cash Received | P2 P4 P7 F-P2 F-P7; R2-E3 |
| Transaction | Bank Received | bank rises; cheque number and date | measured | PASS 7a49b950; PASS eba056ce; PASS 2edd3f09 (P7: 005/00006 = BKR/00008; cheque, bank name, clearing date and Enter path equal); FINAL 000aaaccf: PASS (005/00007 = BKR/00009, 005/00008 = BKR/00010); R2 e00107aa: PASS | PASS 7a49b950 (Enter order, cheque, clearing date); R2 e00107aa: PASS every change, delete, re-entry | P4 P5 P7 F-P5 F-P7; R2-E3 |
| Transaction | Bank Payment | bank falls; cheque number and date | measured | PASS 4a69233f (before #575); PASS 7a49b950; PASS 2edd3f09 (P7: 010/00007 = BKP/00011; Chq Ac Name filled with the payee on both); FINAL 000aaaccf: PASS (010/00008 = BKP/00012, 010/00009 = BKP/00013; payee filled); DIFF U340; R2 e00107aa: PASS | again on the new main; PASS 7a49b950; R2 e00107aa: PASS every change, delete, re-entry | P2 P4 P7 F-P2 F-P7; R2-E3 |
| Transaction | Contra Entry | cash to bank and back; both books agree | measured | PASS eba056ce; DIFF U328 (build difference), U329 eba056ce (C11); PASS 2edd3f09 (P7: 017/00008 = CON/00010 posts equal; unequal save refused with the desktop text); FINAL 000aaaccf: PASS (017/00009-11 = CON/00011-13; unequal save refused with the same text; U329 closed); R2 e00107aa: PASS; F1 list after #641 SAME | PASS eba056ce (emptied voucher removed); R2 e00107aa: PASS every change, delete, re-entry; B368 (desktop saves an unbalanced voucher after Ctrl+D; the web refusal stays, WEB-CHANGE) | P5 P7 F-P5 F-P7; R2-E3 |

Results of earlier rounds (menus in early December, six chains on 21 December) are in `orchestration/compare/findings/`. They were made on older
builds, so every line starts empty.

**LAB-SETUP (suspected)** marks a desktop result that comes from the lab's installation (a missing report file, the missing image database). For money,
weight, stock, tax or a posting it needs the source line or the setting that causes it; without that the difference stays open. Such a row is not
proven.

### Prints still without a desktop picture (check when the desktop is back)

Win(2) round 2 (W2, W2b, W5, W6; [WIN2-ROUND2-2](compare/findings/WIN2-ROUND2-2.md), [WIN2-ROUND2-3](compare/findings/WIN2-ROUND2-3.md))
set every web print beside a desktop picture; W2 / W2b's rows were fixed in #671 and #673 and pass on `0db5fc32`. These prints were printed on
the web but have no desktop picture, because the lab desktop stopped (the vendor's demo limit) before they were taken. They are not compared
yet; take the desktop print and set it beside the web one when the desktop runs again:

- Stock Report prints by Group, Product, Counter and Safe (only the grids have desktop pictures).
- Tag Stock, Summ answered Yes and answered No.
- Ledger Report, account print answered Yes (Ledger with gold and silver), with the size of `Dr` / `Cr` on its closing line (U413).
- Ledger Report with Vch Summ off: Gold and Silver answered No, JmaUdr (G342): the zeros of the lines, and the figures' decimals.
- Stock Report InOut: whether `Closing Balance :` stands under the lines (`ItemLedger.xml:912` hides it when two empty formulas add up to 0).

Added by W8 to W11 (28 December; their desktop view failed on the lab before 27 December, or was never opened):

- Voucher bills: SalesBillA4, SalesBillHz, SalesBillVr, PrRtnBill, PrRtnBillGst, PurcBillA4, OrderBill, OrdVchImg, RateCutBill,
  TagReNumberVch, WhSalesBill, WhSalesRtnBill, WhSalesIsuRec. SalesRtnA4 has one picture (`evidence/C1/l-sr-print-desk.png`, upper half).
- Tag Summ beyond C7, JmUdFine, JmUdFineSl, JmUdAmt, In Out.
- For all of them the web follows the `.rpt` files: fields, formulas, hidden parts and number formats (`rpt_formats.json`).
- To look at first: a party with a debit balance (`500.00 Dr` on most bills, `-500.00 Dr` on SalesBillVr and SalesRtnA4; U450), the silver
  lines of WhSalesBill (three decimals always, U418) and the tax caption (`CGST : 1.50% :`, U472).

Open desktop questions from the same lanes (W3, W4, W5):

- `{@TagOth}` on Approval InOut / Panding prints without a comma (`1200.00`) while the same amount on the Approval voucher prints `1,200.00`:
  what makes the difference (W4).
- A negative value on one of the system-default fields (for example Panding TagOth on a return), to see how the desktop prints it (W4).
- One more value of 1,00,000 or more on a system-default field, to confirm the grouping by three digits (W4).
- U389: the zero format of the Ledger list group and grand totals on the desktop print.
- The totals of MainAcSumm and of the HuId print: their number format on a desktop print.
- Report files missing from `unified/reports`: SafeStkRpt, SalesRtnA4Print, AprBillImg, MainAcSumm; where the desktop prints them from.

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
| E9 | done. Every voucher changed on its screen, box by box, equals a fresh one: 13 screens. **B335-B339**, **B347-B350** fixed (#667), B352-B355, U355, U356 fixed (#674) |
| W7 last table prints | done on 49d6f387e. No difference but **G342** Gold, Silver and JmaUdr with Vch Summ off printed a plain data sheet, **U410** Lbr touched Net wt on In Out, **U411** the book's short name, **U412** the date of Ac Purc, **U413** a small `Dr` on the ledger with gold: all fixed |
| E6 | done, no gap. The desktop half was read from the source: the lab desktop reached its demo limit and does not start |
| W2-W6 prints | done on the web. W2 / W2b print rows fixed in #671 and #673; W3 report-file formats (#668, #670); W5 three checks PASS (two pages and more, decimals and commas, Cash Bank) on 2efb2320; W6 U407-U409 PASS on 0db5fc32. Prints and questions still needing a desktop picture: section 4, "Prints still without a desktop picture" |
| W8-W11 prints and hidden parts | done on the web. Voucher and master layouts (#680), SalesBillHz and SalesBillVr (#681), hidden parts of 72 layouts (#684), number formats, captions and address lines field by field (#687: U415-U419, U447-U450, U470-U472). Printed by Win(2): figures equal the stored vouchers and sums by hand |
| W12 the same bills once more | #684's nine, #686's two and fifteen bills of #687 printed on the web and added by hand: no wrong figure. Found and fixed: **U473** Party Summ printed no voucher lines, **U474** the words of the non-tax Purchase Return, **U475** the labour worked out from Making/g was only a grey hint in LbrAmt |
| W13 prints after #688 | Win(2) printed ten reports again on `a6920bc64`: nothing moved, each in under 2 seconds; U473, U474 and U475 are fixed; the 58 voucher rows of Party Summ equal the 58 vouchers. Found and fixed: **U477** the party's name after the book's name ran over the pieces, **U478** the date is `01/12/23`. Enter in a help where nothing matches takes the row that is current, as `MS_HELP.cs:2196-2222` does |
| W12 In Out | **U476** the labour and other charges of a wholesale voucher were added twice, a fault of the desktop's own selection that the web had copied: a charge of 200 made 400. Printed once now |
| D2, D3 desktop beside web | Win(2) printed the reports and bills of one lab party on both apps: no posting, stock or tax difference; the differences were in the look of the ledger prints. Fixed from its pictures: **U479** the dashes and the labour cell of In Out, **U480** Gold and Jama Udhar: no minus on an Udhar opening, blank for nothing, West with two decimals, the full year, three decimals on Net Closing. No change: **U481** the red rule of the Stock Report is on the web's page, **U482** `Invoice No : -00013` is the file's own formula for a book without a series, the Panding title and voucher line follow the newer source |
| Last full run | all CI suites pass on `d5fef9045`. The year of a busy shop failed on three slow PDFs (Sales Report 115 s for 681 pages, HuId 93 s, Order 9 s): each text of the Crystal pages was a layer of its own, and Chromium walks every layer for every sheet. Now laid out in the grid of its band, the same page (`crystalPage.ts`): Sales Report 13 s, HuId 8 s, Order 3 s, no answer over its limit (run 52315491784) |
| Full run on `a2da8b194`, 28 Dec | clean: API 8,888, browser 2,312 of Lite and 95 beyond it, a full year of a busy shop (1,173 answers, none over its limit, no server error; runs 52335114365 and 52335134915), restore drill |
| Full run on `9729a693b`, 29 Dec | clean, with the new arrangement of the screens (#692): API 8,889, browser 2,313 of Lite and 95 beyond it, web units 1,463, a full year of a busy shop (1,184 answers, none over its limit, no server error; runs 52385417633 and 52385420202), restore drill |
| D6 pictures against the web, 29 Dec | the stone grid's ItName was not on Approval Isu, Approval Rtn, Sales Order, Tag Opening, Tag Cancel and Stock Adjust, though three function rows said so. Fixed as **U484**: the item master's name, shown and not saved, and Enter stops in it. The headings of every other voucher grid were compared with the desktop source at the same time |
| Row numbers, 29 Dec | **U485**: the desktop's `Sr` (column 0) stands in front of the item grids of Purchase, Sales Order, Approval Isu, Approval Rtn and Tag Opening too; the other voucher grids had it |
| **Closing full run on `f5f09a088`, 29 Dec** | clean, with U483, U484 and U485: API 8,889, browser 2,313 of Lite and 95 beyond it, web units 1,463, a full year of a busy shop (1,184 answers, none over its limit, no server error; runs 52404266806 and 52404266643), restore drill |

### Z12: one shop day through the screens, 1 January 2027

On 9c38704ba, mock shop, company 01, location 01. Six users made on User Create, each in a browser of their own, two tills and the tag
desk at the same time. The expected figures were worked out by hand; most before the entries, those the first sheet had wrong before the
evening's reports.

| | Expected and shown |
|---|---|
| Cash, Bank | 2,15,948.50 Dr, 50,600.00 Dr |
| CUST01 | 58,557.75 Dr, gold 3.500 Dr |
| CUST02 | 3,49,891.00 Dr, gold 3.000 Cr |
| SUPP01 | 21,84,596.00 Cr |
| GST output, input | 23,926.45 Cr, 54,396.00 Dr |
| Sales, Purchase | 7,91,537.00 Cr, 15,74,200.00 Dr |
| Discount, Old gold | 834.97 Dr, 31,500.00 Dr |
| Stock | loose gold 272.266 g, tagged 10.000 g |
| Gstr 1, the day's ten bills | 4,31,829.00 taxable, each line right |
| Gstr 2 | 3,31,200.00, tax 4,968.00 + 4,968.00 |
| Company 02, party 00003 | 2,12,553.00 Dr |

- No money, gold or data fault. The first sheet was wrong in five places, the app in none.
- Data Backup, then Restore Data into a copy of the shop that had been spoilt on purpose: 38 report views as before. A shop that did
  not make the file refuses it.
- Rights: the menus of the six users, and Save and Delete without the right, are as chosen. Old gold changed on a reopened bill by a
  user without Purchase Edit: refused, nothing changed.
- Found and fixed: **U487** Run in Ledger Report left the chosen account out, **U488** the question of Sales Report stood under the
  form, **U489** a report that only saves a PDF said nothing.
- Kept as on the desktop: Sales Reg has no UPI column; a walk-in bill typed straight into the grid has no name.
- Open: Gstr 1 joins two bills of two locations with the same number and amount, as `Gstr_1.RPT` does (#480).

### Z13: the other kinds of day, 1 January 2027

On 8a3b6c221, the mock shop of Z12 with the clock moved on: 2 January (silver and wholesale), 3 January (openings, corrections), 1 April
(year end). Through the screens, staff users where the step is theirs. The figures were worked out by hand before the entries.

| | 2 January | 3 January | 2026-2027 after the late bill | 2027-2028, first day |
|---|---|---|---|---|
| Cash | 3,29,773.50 Dr | 2,79,773.50 Dr | 2,79,773.50 Dr | 3,03,163.50 Dr |
| Bank | 50,600.00 Dr | the same | the same | the same |
| CUST01 | 73,549.75 Dr, gold 3.500 Dr | 61,369.75 Dr | 1,01,166.50 Dr, gold 6.000 Dr (B431) | 1,01,166.50 Dr, gold 6.000 Dr |
| CUST02 | 3,22,891.00 Dr, gold 4.000 Dr, silver 200.000 Dr | 3,85,192.00 Dr | the same | 3,75,192.00 Dr, gold and silver the same |
| MIDWAY (opening in the middle of the year) | - | 12,345.50 Dr, gold 2.500 Cr, silver 150.000 Dr | the same | the same |
| SUPP01 | 25,03,484.00 Cr | 25,06,327.00 Cr | the same | the same |
| GST output, input | 27,518.20 Cr, 63,684.00 Dr | 27,521.74 Cr, 63,766.80 Dr | 27,701.74 Cr | 28,091.74 Cr |
| Item GOLD | 272.266 g | the same | 271.266 g | 269.266 g |
| Silver ornaments ORS | -123.250 g | 376.750 g, with the opening tag 426.750 g | the same | 426.750 g |

- **The silver and wholesale day:** Rate cut both ways, Receive against fine, three tags on approval (one back, one sold), Stock Adjust,
  Order Cancel with its advance, Tag Cancel: every balance, every stock and the prints as written beforehand.
- **Corrections:** the rate of yesterday's purchase changed with two of its three tags sold; the weight of a sold tag, the tag taken out,
  the whole purchase deleted: refused, with the reason. A receipt deleted, a bill moved to another party. The same again under Lock Date:
  refused each time, no figure moved. Two persons on one bill: the second is refused, the first one's change stands.
- **Year end:** Year Create, every button of Balance TrFr, a cash bill and a receipt in the new year, a bill of 31/03 in the old year
  (the screen asks for the transfer again), the transfer once more. Parties, cash, bank, gold, silver, nine tags, open orders and
  approvals open as they closed. The old year's reports before and after: only the late bill is new.
- Found: **B430** the tax of a cash bill stood under IGST in the HSN section of the Gst Report (the bill and Gstr 3 were right).
  **B431** the demo customer stood in group 30 PURCHASE, so neither year end carried the balance (our demo data, not a shop's).
- Expectations of mine that were wrong: loose weight of a purchase with WthStk N goes into no stock; an item amount is a whole rupee.
- Kept as on the desktop: an order whose advance a bill has used can be deleted (B262); the book of a loaded bill cannot be changed.

### Z23: the next update of the practice app, rehearsed, 1 January 2027

The mock shop on e05a5fd17, a day of entries made on it, then the newest `main`, as [`web/DEPLOY.md`](../web/DEPLOY.md) does it.

| Step | To 012341216 | To f31c69f70 |
|---|---|---|
| Migrations | none waiting | one: slot 4 KASAR for SRT and 346 (G370), 6 rows |
| Every table, before any sign-in | the same | the same but for those 6 rows |
| Start of the new version | changes no row | changes no row |
| 1,600 answers of the app, old against new | HSN of the year only (B430) | HSN, and the program's count of its migrations |
| Backup of the old version, restored on the new one | 6,534 of 6,534 rows, every shop table equal | not repeated |
| One bill of each kind through the screens | all saved | not repeated |

The exchange with kasar (G370, G371) was then walked through the screen on the updated shop, on SRT and on 346: 60,000 back, 60,100
given, cash 50, kasar 50. The party is nil and the kasar stands in the ledger; changed to 60 and 40 it is still nil; deleted, no
row is left. Kept as browser cases (`salesReturnKasar.mjs`).

### Z22: the reports among themselves, 1 January 2027

A test that stays: the weekly run reads the reports of the full-year shop (20,000 bills, 30,000 tags) and compares them with each
other, to the paisa and the milligram (`web/apps/web/test/full-year-agreement.mjs`, [`speed.md`](../docs/handbook/web/speed.md)).
48 comparisons over 11 periods, 598 reports read: sales, returns, purchases, GST, orders, cash and bank, stock, the year-end carry and the whole
ledger. All agree. What two reports do not share is named with its amount, 1B among them: 230.46 for that year. Found on the way and mended: **B432**,
a sale without tax stood in the GST registers of an invoice book.

### Z24: the whole update, rehearsed on the practice app's mock shop, 1 January 2027

From e05a5fd17 to 11c713c6e, as [`web/DEPLOY.md`](../web/DEPLOY.md) does it.

| Step | Result |
|---|---|
| Backup of the old version, restored | 1,875 rows, every table the same |
| The migrations | change two rows of data: slot 4 KASAR for SRT and for 346 (G370). Besides them only the list of migrations grows, by two |
| 1,600 answers of the app, old against new | 1,590 the same. The other 10 are explained: the Sales Return Register (#766), a new field for advances in bills (#752), and the count of migrations |
| Totals of ten reports | the same |

### The walk through the menus: Company, Master, Tran 1, 1 January 2027

A mock company on 5879087a5, at 1366x768 in a browser without a window, mostly by keyboard. All 30 menus were opened and worked in.
Posting, stock and GST of the vouchers that were followed agree with the desktop's rules, and parties, bank, cash and GST opened the new year as the old one closed.
Found: B439 to B454.

| | Finding | State on 1 January |
|---|---|---|
| **B439** | The list of books ignored what was typed; Enter took the first book, so a sale could land in the estimate book without tax | mended, #779 |
| **B451** | With "sale below the stock" on No only the net weight was compared, with the stock of all years together | mended, #780 |
| **B440** | Esc in the Old Gold window of Sales drops a typed purchase without a question | in work |
| **B441** | Alt+C, D, P and X do nothing on Group, Tax, Employee, Product and AutoItem | in work |
| **B442** | Employee opened from the menu leaves the cursor on the menu; Settings too | in work |
| **B443** | The "Saved" card covers the next bill on Sales | in work |
| **B444** | The rate strip lies over Ref No on Sales when the party has both balances | in work |
| **B445** | Cancel does not return to Voucher No on Sales, Sales Return, Sales Order, Wh Sales and Tag Opening | in work |
| **B446** | The print of Purchase Rtn and the lists of Party and Address appear below the visible screen; Contra's partly | in work |
| **B447** | Party Opening shows the party's code, never the name | in work |
| **B448** | Tag Opening shows one tag row at a height of 768 | in work |
| **B449** | Settings changed but not saved are dropped without a question when another menu is opened. The desktop has no counterpart | to decide |
| **B450** | After the refusal for a missing PAN the cursor stands in a box behind the bottom bar | in work |
| **B452** | New column settings do not reach a Sales screen that was kept half-made | to decide |
| **B453** | Opening Party Opening in a carried year says the balances must be transferred again, though nothing changed | in work |
| **B454** | The name of a backup and the text at the restore give UTC, not the shop's time | in work |

**Not tried,** so nothing is said about it: a real printer or barcode scanner, two people at once, a slow or broken network, another edition.
Of the menus: a second company, logo, delete of a year; Balance TrFr with tags in stock, open orders, approvals or open bills (the mock company
had none; Z12 did this); Undo in Data Refresh; a damaged backup file; photo and family of a party; stones in Item Opening; images and import from
a file; an order's advance settled on a bill; scheme, card and credit note as payment on Sales; old gold on Wh Sales; edit of Purchase Rtn and
Bank Payment; print, edit and delete of Cash Payment and Bank Received.

**Not explained yet:** the ledger of the old year of this mock company differs by 0.40 between debit and credit, one deleted bill by 0.03.
The desktop's rounding can do this, but it was not traced.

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
| Last table prints | **U429** Tag Stock Summ and Counter, **U430** ItemLedger, **U431** Ledger with gold and silver, **U432** Ac Sale / Ac Purc, **U433** In Out and the Gold / Silver summaries: drawn from their Crystal files. Wrong before and corrected: In Out and the ledger with gold printed lines that the file hides, Ac Purc put a minus on a return, two addresses, and each party of Ac Sale / Ac Purc now starts a page |
| Two helps at once | **U434** a tag search that answered late opened its help over the voucher help of Tag Cancel, and the two took the cursor from each other without end; the newest one holds it now, in every help window (`HelpDialog.tsx`). Found while looking for a rare timeout of one CI case; that timeout itself did not come back in 16 runs of the same path, so a failing browser case now prints the open windows, the cursor and the unanswered requests |
| Editions | **U424** in Lite the shortcut row and the keys offered Rojmel, Order Zoom, Tag Estmate, Bill Wise Rec and Rate Cut; found on the owner's demo, because the browser test server runs without an edition (`strip.lite-shortcuts` in `voucherShell.mjs`) |
| Screens beside the desktop | **U483** all 49 Lite screens drawn at 1366x768 and compared with the desktop's pictures: every function was there, the arrangement was not. Names, captions, order and places now follow the desktop (`desktop-adaptations.md`, The arrangement of the screens); SalesBillVr and TagCanBill print the two amounts without a thousands separator, as the desktop's pages |
