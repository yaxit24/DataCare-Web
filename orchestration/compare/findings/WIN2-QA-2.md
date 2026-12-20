# Win(2) final side-by-side QA, part 2 (21 Dec 2026): Cash/Bank, Masters and Tag menus

Part 2 of the final QA ([part 1](WIN2-QA-1.md); brief [lab/FINALQA.md](../lab/FINALQA.md)): lanes Q3 (Cash Received,
Cash Payment, Bank Received, Bank Payment, Contra Entry, Fine Jv Entry, Daily Rate, Order Cancel) and Q4 (Party,
Address, Product, Group, Item, AutoItem, Employee, Tax, Party Opening, Item Opening, Tag Opening, Only Tag Entry, Tag
Cancel, Tag Print, Stock Adjust), live Lite desktop vs web `main` **ad98fa0c**, 1366x768. Screenshots:
[evidence/finalqa/](../evidence/finalqa/).

## Summary

- Q3: on every menu the saved cash/bank rows, ledger legs and day-book rows are **equal on both apps**, messages and
  delete texts match; Daily Rate MATCHES; 5 low differences (Enter stops, a missing balance label, help columns).
  C3-02..08, 13, 14, 16, 18 confirmed fixed.
- Q4: Product, Group, Item, AutoItem, Employee, Tax, Address, Item Opening MATCH (saved rows / stock equal where
  compared); 9 differences (4 medium: Tag Opening date Enter, Stock Adjust / Tag Cancel focus and Sign, tag-less
  counter, Party Opening Cr/Dr Enter; 5 low). Party Opening saved rows equal.
- No high finding in part 2. Q4 could not compare some desktop saves (Group delete refusal, Tax save, Address /
  AutoItem / Party rows, Tag Cancel edit/delete, Stock Adjust delete, Only Tag Entry save): listed in its Coverage.

## New plan rows

| ID | Gap | WP |
|---|---|---|
| U262 | Cash/Bank multi-line grid never shows the picked party's balance | WP-V1 |
| U263 | Order Cancel: help lacks Year and Book; Enter walk and post-save focus differ | WP-T3 |
| U264 | Fine Jv has no Enter stop on Ac Name; Contra Dr row skips the CrAmt stop | WP-V2 |
| U265 | Tag Opening / Only Tag Entry: Enter in the Date box is dead; after Save the voucher stays loaded | WP-M2 |
| B250 | Tag Opening writes the item's Labour % into BAR_DETL.LBR_PRC on a gram-labour tag | WP-M2 |
| U266 | Stock Adjust / Tag Cancel: after a typed tag the focus is lost and Sign stays empty | WP-T4 |
| B251 | Stock Adjust tag-less line saves no counter | WP-T4 |
| U267 | Master screens: three look/Enter differences | WP-M1 |
| U268 | Party Opening: Enter on a Cr/Dr list does not move on | WP-M1 |

## Lane Q3

## QA-Q3: final side-by-side QA, Cash Received, Cash Payment, Bank Received, Bank Payment, Contra Entry, Fine Jv Entry, Daily Rate, Order Cancel

Builds: desktop NextDm Jul 2025 Lite (`01 - DATACARE SOFTECH - 2023-2024 - ABC - L`, lab data), web `main` ad98fa0c from `C:\Users\DELL\wt\lab-build`, 1366x768. Lane Q3, 20 Dec 2026 night. Scripts in `lanes\Q3\`. Evidence in `evidence\finalqa\` (`Q-<menu>-<n>-desk.png` / `-web.png`; SQL read-outs `Q3-cr-desk-ac.txt`, `Q3-cr-desk-roj.txt`, `Q3-cr-web-ac.txt`).

Own data: I did not create new `Q3` parties (a desktop party create is a long GUI trip on the shared window); I used parties that exist on both apps with the same content: `Q1 RAMESH` (desktop 000212 / web 100220), `C3 RAMESH` (000201 / 100201), `C3 SURESH` (000202 / 100202), accounts CASH, BANK A/C, CASH ON HAND, and Q1's open Sales Order (desktop 020/00003, web SOR/00007, advance 5,000) for Order Cancel; the order was cancelled and the cancel deleted again on both apps, so Q1's data is as I found it. Vouchers I made (desktop / web):

| Menu | Desktop | Web | Content |
|---|---|---|---|
| Cash Received | book 001 / 00005 (edited 1500 to 1600, then deleted) | RCT / 00006 (edited 1500 to 1600, then deleted) | row 1 Q1 RAMESH 3,000 kasar 20; row 2 C3 RAMESH 1,500 (remark `q3 two's`) |
| Cash Payment | 002 / 00002 (kept) | PAY / 00002 (kept) | C3 SURESH 2,000 kasar 50, remark `q3 paid's` |
| Bank Received | 005 / 00003 (kept) | BKR / 00004 (kept) | Q1 RAMESH 10,000, charges 100, chq 445566, bank `hdfc bank's`, remark `q3 neft's` |
| Bank Payment | 010 / 00004 (kept) | BKP / 00005 (kept) | C3 SURESH 3,000, charges 25, chq 778899 |
| Contra Entry | 017 / 00004 (kept) | CON / 00005 (kept) | Dr BANK A/C 5,000, Cr CASH ON HAND 5,000 |
| Fine Jv | 078 / 00003 (kept) | FJV / 00005 (kept) | Gold: Dr C3 RAMESH 7.250, Cr C3 SURESH 7.250 |
| Daily Rate | 15/12/2023 (kept) | 20/12/2026 (kept) | gold 62,000, silver 74,000 |
| Order Cancel | 081 / 00003 (deleted) | ORC / 00005 (deleted) | Q1 RAMESH order, Adj 4,500, Ksar 500, paid 4,000 cash |

Lab notes (not web findings): (1) this time the desktop party/account pick did not raise the NextImage box on Cash/Bank/Contra/Fine Jv (no 30 s pause). (2) Desktop print View was not re-run (known HRESULT 0x800A5023, Q1); web print was opened (`Q-cashpay-9-web.png`: PAYMENT ORIGINAL, Vch No 00002, C3 SURESH, Rs 2,000, "TWO THOUSAND", Net Due 3,570.00 Dr). (3) The desktop Clearing Dt grid cell is a raw text cell with a key-up handler that inserts "/" (`TR_CASH.cs:3830-3846`); typing the date at normal speed produced `22//1/2/22` and Save raised `Error Found: String was not recognized as a valid DateTime.Couldn't store <22//1/2/22> in CLR_DATE Column. Expected type is DateTime. Click Ok to Exit.` (`Q-bankrec-6-desk.png`). The web date box cannot be mis-keyed that way; this is a desktop weakness, not a web difference. I saved the desktop Bank Received/Payment with the default clearing date (= voucher date); the web ones with 22/12 and 23/12/2026, and the web writes them as the desktop's source does (AC_DATA `VCH_DATE` = clearing date, `CLR_DATE` = voucher date, `Ac_Ledr.cs:590-596`). (4) ROJ_MEL_DATA column order for the **cash** books: the lab desktop (and the source `Ac_Rojmel.cs:179-193`) writes AC_CODE = party, LD_CODE = cash account; the web writes AC_CODE = cash, LD_CODE = party, on purpose (`cashBankLegs.ts:366-368`: "measured 56/56 and 175/175 in Next24M", real-data order). The Bank books are party-first on both. Not filed (recorded, real-data based). (5) Another lane's tabs were open on the desktop (Purchase 1, Balance TrFr 137, Company 138, Address 139, Product 140, Group 141, Cash Received 143, Address 144); I did not touch them and closed only my own. A stray Enter reached the sidebar once and opened a second "Bank Received" tab, which I closed without saving.

### Verdict table

| Menu | Verdict (MATCHES / n differences) | Scenario run | Known open rows re-checked |
|---|---|---|---|
| Cash Received | 1 difference (Q3-01 low); rows, messages, flow otherwise equal | Multi-line cash receipt, 2 parties, kasar 20 on row 1, remark with apostrophe on row 2; save; reopen with `<`, edit row 2 amount, save; delete (Yes); SQL on CASH_DATA / AC_DATA / ROJ_MEL_DATA; web print | C3-02 (remark upper-cased, apostrophe dropped: fixed on both), C3-03 (Enter order party, remark, amount, kasar: now equal), C3-06 / U213 (delete texts equal), C3-13 / C3-18 (after edit the web clears to the next number: fixed), C3-08 (`<` `>` buttons present), C3-04 (Time and Day boxes present), C3-09 |
| Cash Payment | 1 difference (Q3-01); rows equal | C3 SURESH 2,000, kasar 50, remark with apostrophe; save; SQL | C3-01 (book balance label now present on both), kasar leg direction (party Dr 50 / kasar Cr 50 equal) |
| Bank Received | 1 difference (Q3-01); rows equal | Q1 RAMESH 10,000, charges 100, chq 445566, bank name, chq ac name, remark; save; SQL | C3-07 (Bank Name / Chq Ac Name now saved on web), C3-14 (Enter order party, remark, bank name, chq ac name, chq no, clearing date, amount, charges, kasar: equal; clearing date default = voucher date on both), B117 (charges leg to BANK CHARGES A/C equal), B204 |
| Bank Payment | 1 difference (Q3-01); rows equal | C3 SURESH 3,000, charges 25, chq 778899, bank name; Chq Ac Name filled with the party on both; save; SQL | B118 (payee filled by the pick: equal), U117 |
| Contra Entry | 1 difference (Q3-05 low); rows in CONTRA_DATA / ROJ_MEL_DATA equal | Dr BANK A/C 5,000 / Cr CASH ON HAND 5,000 with narrations; save; SQL; web only: unbalanced save and a date outside the year (messages) | C3-05 / U212 (Enter from the date now goes to the Dr/Cr cell then the account: equal), C3-15 (rejected, recorded: desktop book 017 is `O` and posts AC_DATA, the web `CON` is `I` and does not; unchanged, see Coverage), C3-12, C3-16 |
| Fine Jv Entry | 1 difference (Q3-04 low) | Gold, Dr C3 RAMESH 7.250 / Cr C3 SURESH 7.250, descriptions with apostrophe; save; SQL on CONTRA_DATA / AC_DATA / ROJ_MEL_DATA | C3-11 (header still shows Book / Year / Location boxes: still open), C3-17, B109, U108 |
| Daily Rate | MATCHES | Date, gold 62,000, silver 74,000 (grid recomputes every group), Save, "Data Are Saved.", reopen of the date on the desktop; RATE_MAST rows compared | none open |
| Order Cancel | 2 differences (Q3-02 low, Q3-03 low); posting equal | Q1 RAMESH's order via the pending-orders help, Adj 4,500, Ksar 500, paid 4,000 from cash; save; SQL; reopen with `<`; delete (Yes, "Delete Success.") | U10 / U16 (balance label and F1 list present), B212, B220 |

### Findings

#### Q3-01 [U] Cash Received / Cash Payment / Bank Received / Bank Payment (multi-line grid) — the party's balance label (`LOpAmt`, "7785.00 : Cr Amt") is never shown
- Severity: low (the operator does not see how much the party owes or is owed while keying a receipt or payment)
- Scenario: Cash Received, multi-line grid; row 2 pick C3 RAMESH (code 000201 / 100201). Same on Cash Payment (C3 SURESH), Bank Payment (C3 SURESH).
- Desktop (expected): after each grid pick the label under the grid (right of "It Desc") shows the picked party's balance as of the voucher date: Cash Received `7785.00 : Cr Amt` (`Q-cashrec-8-desk.png`; SQL Cr minus Dr of 000201 = 7,785), Bank Payment `3610.00 : Dr Amt` (`Q-bankpay-2-desk.png`); a party with no balance shows `: Amt`. Source `TR_CASH.cs:2275-2288` (grid pick) and `:2789-2797`, `MsAcBal`.
- Web (actual): in the multi-line grid nothing is shown for the picked party (`Q-cashrec-4-web.png`, `Q-cashrec-21-web.png`); only the book balance at the top (`113703.00 : Dr Balance`). The one-party form does show a party banner (`Q-cashrec-20-web.png`: "Q1 RAMESH 5,000.00 Cr"), so the data exists; the grid does not call it. Adaptation line `desktop-adaptations.md` "Party balance banner" only records the banner as a web addition, not its absence in the grid; plan row U10 is ticked for the single-party mode only.
- Evidence: the six screenshots above; SQL `SELECT AC_CODE,SUM(CR_AMT)-SUM(DR_AMT) FROM AC_DATA WHERE AC_CODE IN ('000201','000212') GROUP BY AC_CODE` gives 7785 / 5000.
- Edition check: Lite menus (Tran 1), no branch; the desktop grid is the only layout there.
- Needed: in the multi-line grid, after a party pick (and when the cursor enters a row) show the picked row's party balance as the desktop label does (`<abs> : Cr Amt` / `: Dr Amt`, `: Amt` when empty or zero), as of the voucher date and time.
- Fix hint: `web/apps/web/components/CashBankGrid.tsx` (reuse the party-balance fetch of the one-party form in `PaymentForm.tsx`).
- How to verify: Cash Received, tick Multi-line, pick a party with a balance in row 1: the balance appears; pick a second party in row 2: it changes to that party's.
- Plan check: related to U10 (ticked for single-party), U202 (book balance, fixed) but differs: grid mode.

#### Q3-02 [U] Order Cancel — the pending-orders help has no Year and Book columns
- Severity: low (two orders with the same number in different years or books cannot be told apart in the list)
- Scenario: Order Cancel, Vch No Enter, date Enter, OrdNo cell: Enter (desktop) / F1 (web).
- Desktop (expected): `DataCare Help` with eight columns PartyName, AcCode, VchNo, OrderDt, Amount, AdjAmt, Year, Book (`Q-ordcancel-2-desk.png`: Q1 RAMESH 000212 00003 16/12/2023 5000.00 0.00 2023-2024 020). Source `TR_SL_ORD_ADJ.cs:2523` (`A.CO_YEAR AS YearL, A.CO_BOOK AS BookL`).
- Web (actual): six columns (Party Name, AcCode, VchNo, Order Dt, Amount, AdjAmt) (`Q-ordcancel-2-web.png`); `web/apps/web/components/OrderCancelOrderHelp.tsx:112-119`; the row data already carries `ordYear` and `ordBook` (line 11, 124).
- Evidence: `Q-ordcancel-2-desk.png`, `Q-ordcancel-2-web.png`.
- Edition check: Lite menu (Other), no branch.
- Needed: add the Year and Book columns after AdjAmt, with the values the row already holds.
- Fix hint: `OrderCancelOrderHelp.tsx` table header and row cells.
- How to verify: Order Cancel, open the help: eight columns, Year `2026-2027` and Book `SOR`.
- Plan check: related to U16 (list content for the voucher help) but differs: the order help.

#### Q3-03 [U] Order Cancel — after pick the Enter walk skips cells the desktop stops on, and after Save the cursor is not in Vch No
- Severity: low
- Scenario: Order Cancel, pick Q1 RAMESH's order from the help, then keep pressing Enter; Adj 4500, Ksar 500; Save.
- Desktop (expected): after the pick, Enter fills OrdAmt/AdjAmt/PaidAmt and the cursor visits AcCode, Ac Name, It Desc, OrdAmt, AdjAmt, KsarAmt, PaidAmt, PaiidAc, Paid Ac Name (focus read at each Enter; `Q-ordcancel-5-desk.png`, `Q-ordcancel-7-desk.png`). After Save the form clears, Vch No shows the next number (00004), the Print Menu opens and the cursor is in Vch No (`CLEAR_DATA` ends `tVchNo.Focus()`, `TR_SL_ORD_ADJ.cs:3181`; `Q-ordcancel-8-desk.png`).
- Web (actual): the walk is OrdNo, It Desc, AdjAmt, KsarAmt, PaiidAc (the read-only AcCode, Ac Name, OrdAmt, PaidAmt are not stops); after Save the form clears and shows "Posted - Order Cancel #5 Print" but the cursor stays in the PaiidAc box (`Q-ordcancel-8-web.png`, focus read `PaiidAc row 1 = CASH`).
- Evidence: `Q-ordcancel-7-desk.png`, `Q-ordcancel-7-web.png`, `Q-ordcancel-8-desk.png`, `Q-ordcancel-8-web.png`.
- Edition check: Lite menu, no branch.
- Needed: put the cursor in Vch No (number selected) after a successful save, as Cash/Bank, Contra and Fine Jv already do; optionally keep the read-only cells as Enter stops to match the desktop key count.
- Fix hint: `web/apps/web/app/(app)/txn/order-cancel/page.tsx` post-save reset.
- How to verify: save an Order Cancel: the cursor is in Vch No with the next number selected.
- Plan check: not covered by U212-U218 (Contra/Cash only).

#### Q3-04 [U] Fine Jv Entry — Enter does not stop on the Ac Name cell
- Severity: low
- Scenario: Fine Jv, date, Enter, Enter, AcCode `000201` / `100201`, Enter, then Enter again.
- Desktop (expected): AcCode, Ac Name, It Desc, CrFine, DrFine are Enter stops per row (focus read: AcCode (397), Ac Name (497), It Desc (730), CrFine (950), DrFine (1057); `Q-finejv-3-desk.png`). Ac Name is an editable cell; text typed there replaces the name that is saved to CONTRA_DATA.AC_NAME and ROJ_MEL_DATA.AC_NAME (my first mistyped run saved nothing, but showed the cell takes the text). Source `TR_CONTRA.cs` grid KeyDown (same grid as Contra, which the web does stop on).
- Web (actual): AcCode, It Desc, CrFine, Fine (the Ac Name is a read-only label) (`Q-finejv-3-web.png`); the web Contra screen does stop on its Name cell, so Contra and Fine Jv differ on the web.
- Evidence: `Q-finejv-3-desk.png`, `Q-finejv-3-web.png`.
- Edition check: Lite menu (Tran 2), no branch.
- Needed: the same Name stop as the web Contra grid (an input that defaults to the picked account name).
- Fix hint: `web/apps/web/app/(app)/txn/fine-jv/page.tsx` row cells and `plainEnter` order.
- How to verify: Fine Jv, pick an account, Enter: cursor in Ac Name, Enter: It Desc.
- Plan check: related to U108 (Fine Jv keyboard) but differs: the Name stop.

#### Q3-05 [U] Contra Entry — Enter from It Desc of a Dr row stops on the empty CrAmt cell on the desktop; the web goes straight to DrAmt
- Severity: low (one Enter more per Dr row for a trained operator)
- Scenario: Contra, row 1 Dr BANK A/C: AcCode, Enter, Enter (name), description, Enter.
- Desktop (expected): the cursor stops on CrAmt (0.00) and the next Enter moves to DrAmt (focus read at (950,192) then (1057,192); `Q-contra-5-desk.png`). A Cr row stops on CrAmt first and the Enter after the amount moves to DrAmt, then to the next row's AcCode.
- Web (actual): the Dr row goes description to DrAmt (the Cr cell is a read-only 0.00) and Cr row goes amount to the next row's account (`Q-contra-row1-web.png`, `Q-contra-row2-web.png`).
- Evidence: `Q-contra-5-desk.png`, `Q-contra-row2-web.png`.
- Edition check: Lite menu, no branch.
- Needed: make the walk visit both amount cells on every row in the desktop order (CrAmt then DrAmt), or record the difference in the adaptations file.
- Fix hint: `web/apps/web/lib/contraKeys.ts` `amountKey`.
- How to verify: Contra, Dr row: description Enter lands on CrAmt, Enter on DrAmt.
- Plan check: not covered by U212 (which fixed the date-to-grid step).

### Coverage

| Menu | Check | Result |
|---|---|---|
| Cash Received | open: first focus Vch No, default date, next number, Time and Day boxes, `<` `>`, book balance label | equal (desktop `30920.00 : Cr Balance` vs web `113703.00 : Dr Balance`; same Cr minus Dr formula on each company's cash account) |
| Cash Received | Enter walk date, AcCode, It Desc (remark), amount, kasar, next row | equal; blank Enter in AcCode opens the help and a second Enter picks the first row on both |
| Cash Received | save: CASH_DATA, AC_DATA legs (party Cr / cash Dr, kasar legs), ROJ_MEL_DATA, kasar account (00057 desk, KASAR web, names differ by company), IT_DESC upper-cased without apostrophe | equal |
| Cash Received | edit (row 2 1500 to 1600): rewrite, form clears to next number, print box (desktop) / saved banner (web) | equal apart from the recorded print mechanics (G101) |
| Cash Received | delete: `Are You Sure To Delete This Voucher now?` then `Delete Success.`, rows gone from CASH_DATA and AC_DATA | equal |
| Cash Received | zero amount in a cell, print View (desktop HRESULT known), Employee help | not re-run (verified by earlier lanes, C3-09, C3-10) |
| Cash Payment | save rows incl. kasar direction (party Dr 50, kasar Cr 50), IT_DESC | equal |
| Bank Received | grid columns Chq No, Clearing Dt, Amount, Charges, Kasar, Remark, Bank Name, Chq Ac Name; Chq Ac Name stays empty on the desktop for a Bank Received, the web multi-line grid fills it with the party name when empty (recorded `desktop-adaptations.md` "Payee (B118)", "not changed here"); rows otherwise equal (CASH_DATA, AC_DATA 101/102/105/106, ROJ_MEL 01/02/05) | equal except the recorded payee fill |
| Bank Payment | Chq Ac Name filled by the pick (`C3 SURESH`) on both; the desktop has a Chq print button, the web a Print Cheques button after save (recorded); rows 107/108/111/112 equal | equal |
| Contra Entry | rows CONTRA_DATA (CR row first as SR 1, LDR_TYPE 0/1, VCH_TYPE JV/CON per book) | equal |
| Contra Entry | AC_DATA legs: desktop book 017 `Contra Entry` is BOOK_INOUT `O` and wrote two AC_DATA legs; web book `CON` is `I` and wrote none | still different, rejected as recorded (C3-15, `desktop-adaptations.md` "Ledger legs follow the book's direction"); the operator must set the web book to Outward in Books for the cash and bank balances to move |
| Contra Entry | messages: web `You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....` and `You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...` equal the source text (`TR_CONTRA.cs` lines 2660-2720); shown as a banner, the desktop as a MsgBox (recorded) | equal text |
| Fine Jv | rows CONTRA_DATA (CR_FINE 7.25 on C3 SURESH, DR_FINE 7.25 on C3 RAMESH, IT_TYPE G), AC_DATA 103 / 204 (FINE_WT 7.25, signs + and -), ROJ_MEL_DATA | equal |
| Fine Jv | header Book / Year / Location boxes on the web, Time and Day on the desktop | still open (C3-11, VERIFY-V3) |
| Daily Rate | grid recompute (Rate10gm 916 57,040; FGL 62,000; silver groups 658 / 678 / 666 / 740 / 592), message `Data Are Saved.`, 8 desktop rows vs 9 web rows (web has an extra group V3G, lab data), reload by date | equal |
| Order Cancel | SL_ORD_ADJ (ORD_AMT 4500, PAID_AMT 4000, KASAR_AMT 500, ORD_BAL_AMT 5000, PAID_AC cash, ORD_SIGN `-`), AC_DATA four legs (party Dr 4000 / cash Cr; party Dr 500 / kasar Cr), ROJ_MEL | equal apart from leg numbering 001-004 (desk) vs 101-104 (web) and SR_NO 0 vs 1, the recorded older-build numbering |
| Order Cancel | delete: confirm text equal; `Delete Success.` is a MsgBox on the desktop and a banner on the web | look only |
| All | print preview of a saved voucher: desktop not run (known error), web opens the voucher print | web ok |

## Lane Q4

## QA-Q4 (final side-by-side, lane Q4: Party, Address, Product, Group, Item, AutoItem, Employee, Tax, Party Opening, Item Opening, Tag Opening, Only Tag Entry, Tag Cancel, Tag Print, Stock Adjust)

Desktop: NextDm Lite, company 01, year 2023-24 (system date 02/12/2026 on the desktop, a 2023-24 date typed before saving). Web: main ad98fa0c, company 01, 2026-27, 1366x768. Test data (Q4 prefix): product `Q4`, group `Q4G`, item `Q4Q4G`, party `Q4 SURESH`, address `Q4 ADDR ONE`, employee `Q4 EMP ONE`. Screenshots `Q-<menu>-<n>-desk.png` / `-web.png` in `evidence\finalqa\`.

NOTE: the shared desktop was held by lane Q3 for more than an hour at the start, so the desktop sessions were short; what was not compared on the desktop is listed under Coverage.

| Menu | Verdict | Scenario run | Known open rows re-checked |
|---|---|---|---|
| Product | MATCHES | Empty Enter, Enter on blank name, save, empty save (`Enter Product Code.`), duplicate code message, load by list, delete confirm + `Delete Success.` | none open |
| Group | MATCHES (1 low wording note Q4-06) | Walk Gr Code -> Name -> Item Type -> Trade Type help -> touches -> Sales Ac help -> Purchase Ac help -> Hsn -> Rate Tax % -> Save; saved row compared | C5-04 now fixed (0 / defaults) |
| Item | MATCHES (Unit Name default differs only because 3 web items have a blank unit, data) | Pr help type-ahead, Gr help, full Enter walk Pr -> Gr -> Item Code -> Tag Type -> Name -> Safe -> Hsn -> Unit -> Rate Per -> Labour Rate -> Labour % -> Ght % -> Conversion -> Discount -> Item Rate -> Oth itm Rate -> Oth Dtl Rate -> Bag Weight -> Save; saved row; product used in an item: delete refused | C5-01/05 (Ght %) are not differences on this desktop build (it has the box); C5-06/07 fixed |
| AutoItem | MATCHES (walk and layout; save compared on the web only) | Group Q4G help, grid Pr Code/Pr Name/MinStk/Y-N, Enter goes to the Y/N cell of row 1 and down the rows on both | C5-17 (NULL columns) not re-run on the desktop |
| Employee | MATCHES | Name, Account help, User, Amount, Day Hour Enter walk, save, empty save (both save a blank-name employee 005/004; desktop later shows the "Employee Name already Exist" box on a blank name), saved rows | C5-10 (Day Hour) is not a difference on this build |
| Tax | MATCHES (screen walk only; save not compared, see Coverage) | Code, Name, Tax %, Add Tax %, Ac Code help, grid Tax Type/Name/Ac Code/Tax % | C5-18 not re-run |
| Address | MATCHES (walk, layout, save message; saved row not compared) | Name -> Group -> Mobile -> Phone -> Con Person -> Add1-3 -> City -> Pin -> City Area -> Country -> State -> District -> Email -> Birth/Anv/L Birth -> Save | C5-16 (e-mail case) fixed on the web per plan, not re-run |
| Party | 1 difference (Q4-08) | Name, Group (20), Type, ... full Enter walk to Opening Silver, Other Detail tab, save (`Data Are Saved.`), empty save on web | C5-13 (Other Detail boxes) now matches; C5-21 (Lcs No) still reproduces = Q4-08 |
| Party Opening | 1 difference (Q4-09) | Party pick, Amount 500 Cr, Gold 8.797 Cr, Save, OP_DATA and AC_DATA rows (match) | C5-14 (DmPcs/DmWt/DmAmt on the web grid) still reproduces but the Jun 2026 source has them and the running NextDm (Jul 2025) has not: left as recorded; C5-15 (summary table) now matches |
| Item Opening | MATCHES on the rows (ITM_OPBL and MAIN_STOCK ITOBL amounts equal), no new difference | Gold, ItCode, Pcs 2, GrWt 20, Touch 92, Rate 6000 -> Fine 18.400, ItmAmt/NetAmt 110,400.00 on both; save `Data Are Saved.`; empty Gold save | note: desktop VCH_NO of the row is blank (type not committed by my keystrokes), web `G` |
| Tag Opening | 3 differences (Q4-01, Q4-02, Q4-03) | Date Enter, item help, Counter help, Pcs/GrWt, stones hand-off, save, saved rows | U227 still differs as recorded (HuId cell) |
| Only Tag Entry | covered by Q4-01 (same page) | Open (Vch No -> Vch Date -> It Type -> Itm Code), desktop screen vs web | desktop starts in Vch No and walks to Itm Code, the web stops in Date (Q4-01) |
| Tag Cancel | 1 shared difference (Q4-04: no first focus, focus lost after a tag) | Tag Q4G00003 / Q4G100001, Save, BAR_CAN_DETL rows | Enter walk, saved rows match (LBR_PRC differs as in Q4-03) |
| Tag Print | 1 difference (Q4-07) + MATCHES on the label | Book -> Vch No -> TagNo, tag Enter, Print: label preview on both | label content matches (tag, G/N weights, LP, barcode, group code) |
| Stock Adjust | 2 differences (Q4-04, Q4-05) | Tagged line (-) and tag-less line (+), Enter walk, save, MAIN_STOCK rows | U225 (N row in tag help) not re-run; U231 counter help for unknown counter not re-run |

### Findings

#### Q4-01 [U] Tag Opening / Only Tag Entry: Enter in the Date box does nothing on the web; the desktop moves on
- Severity: medium (the operator is stuck at the second box and must reach for the mouse or Tab)
- Scenario: open Tag Opening (Master > Tag Opening). Desktop (book 000, date typed 15/12/2023): Enter in Vch No, type 15122023, Enter in Vch Date. Web (`/txn/tag-opening`, date 15/12/2026): Enter in Voucher No, then Enter (also with 15122026 typed, also with a valid date filled) in Date.
- Desktop (expected): focus goes Vch No -> Vch Date -> Lot box -> grid ItCode cell (4th Enter opens the item help ItemName/ItCode) (`Q-tagop-date-desk.png`, `Q-tagop-1-desk.png`). Source `TR_TAG_OPBL.cs:11928-11935` (`mVchDate_KeyDown`: SetDate, then `SendKeys.Send("{tab}")` when the date is right).
- Web (actual): Enter in Date keeps the focus in Date every time (checked 8 Enters, no message); Tab leaves it. Cause: `web/apps/web/app/(app)/txn/tag-opening/page.tsx:1030-1038` renders `DesktopDateInput` without `onAdvance`, so `components/DesktopDateInput.tsx:145-148` commits the date and calls nothing (Tag Cancel passes `onAdvance`, `TagCancelForm.tsx:1063`).
- Evidence: `Q-tagop-1-web.png` (cursor still in Date after Enter x8), `Q-tagop-2-web.png`; desktop `Q-tagop-date-desk.png`.
- Edition check: Lite menu, same form on both (Only Tag Entry is the same page with `?mode=TAG GEN`).
- Needed: Enter in a valid date moves to the next box (Book/Lot No ... as the web's header order, ending in the first grid ItCode cell), exactly as Enter does in the other header boxes. Why: every tag voucher is keyed with the keyboard; a dead Enter in the second box breaks the trained flow.
- Fix hint: pass `onAdvance={() => focus Lot No / first item cell}` to the Date input of tag-opening/page.tsx.
- How to verify: open Tag Opening, Enter, Enter: the cursor leaves the date box.
- Plan check: related to U227 (Enter order) and U228 (Tag Cancel date) but neither covers the Tag Opening date box.

#### Q4-02 [U] Tag Opening: after Save the desktop clears to the next voucher and opens the copies dialog; the web keeps the saved voucher loaded
- Severity: low (look / flow; the next voucher needs a New/Cancel first)
- Scenario: Tag Opening, item `Q4916` (desktop) / `Q4Q4G` (web), one tag, gross 10, Save.
- Desktop (expected): no message; the form clears: Vch No 00004 (next), date back to the system date, empty grid, then the print choice Original / Duplicate / Triplicate with View / Print / Exit (`Q-tagop-save-desk.png`, `Q-tagop-after-desk.png`). Source: same pattern as `TR_TAG_CAN.cs:5296-5306` (U229); Tag Opening `TR_TAG_OPBL.cs` save then `CLEAR_DATA`.
- Web (actual): `Loaded #00012` and `Saved - voucher #12 - 1 tag(s)` stay on a voucher that remains open for editing (`Q-tagop-5-web.png`); no print choice.
- Needed: as U229 for Tag Cancel/Stock Adjust: after a successful Save clear to the next voucher and open the shared print choice. Plan check: U229 covers only Tag Cancel/Stock Adjust, U224 only Approval; Tag Opening is not covered.
- How to verify: Save a Tag Opening: next Vch No, empty grid, print choice shown, a second Save creates a second voucher.

#### Q4-03 [B] Tag Opening: the saved tag row carries the item's Labour % in BAR_DETL.LBR_PRC; the desktop writes 0
- Severity: low/medium (a stock row column; LBR_RATE and LBR_AMT are equal, so the money is the same on this tag)
- Scenario: item with Labour Rate 450, Labour % 8 (desktop `Q4916`, web `Q4Q4G`), Tag Opening, gross 10, no typing in the labour cells, Save.
- Desktop: `BAR_DETL` Q4G00001: LBR_PRC 0, LBR_RATE 450, LBR_TYPE G, LBR_AMT 4500, ITM_NWT 10, ITM_FINE 10 (query `SELECT * FROM BAR_DETL WHERE IT_CODE='Q4916'`).
- Web: `BAR_DETL` Q4G100001: LBR_PRC 8.0000, LBR_RATE 450.00, LBR_TYPE G, LBR_AMT 4500.00, NET 10, FINE 10.
- Needed: do not copy the item's Labour % into the tag's LBR_PRC unless the labour type is percentage (the desktop row stays 0 with type G). Why: reports and labour re-pricing that read LBR_PRC would treat the tag as 8 % rated.
- Evidence: `Q-tagop-save-desk.png` (desktop), `Q-tagop-5-web.png`; SQL above.

#### Q4-04 [U] Stock Adjust / Tag Cancel: no cursor on open; after a typed tag the web loses the focus and leaves Sign empty; the desktop defaults Sign to `-` and moves to the next row
- Severity: medium (a tag line cannot be keyed with Enter; Save refuses a blank sign)
- Scenario: Other > Stock Adjust (desktop vch 00002, date 15/12/2023; web SAJ 00004, 15/12/2026). Tag `Q4G00001` / `Q4G100002` typed in TagNo row 1, Enter.
- Desktop (expected): on open the cursor is in Vch No (`tVchNo`); Enter -> Vch Date -> TagNo cell. After the tag Enter the row fills (ItCode, Counter 001, Pcs 1, 10.000 / 10.000, Fine 10.000), Sign shows `-` and the cursor is on TagNo of row 2 (`Q-stockadj-3-desk.png`).
- Web (actual): nothing is focused on open (`document.activeElement` is BODY, `Q-stockadj-1-web.png`); after the tag Enter the row fills but Sign is empty and the focus is BODY again (`Q-stockadj-3-web.png`); the operator must click Sign (a blank sign then refuses with `Please Insert Item Sign + or - then Try`). Same on Tag Cancel (BODY after the tag Enter).
- Needed: focus Vch No on open; a picked tag defaults Sign `-` (Stock Adjust) and the cursor goes to the next row's TagNo cell. Why: a trained operator keys tag lines with Enter only.
- Plan check: U228/U231 cover the Vch No / helps, not first focus or the focus after a tag.

#### Q4-05 [B] Stock Adjust, tag-less line: the desktop fills Counter 001 on the item pick and saves TBL_CODE '001'; the web saves ''
- Severity: medium (counter-wise stock of an adjusted item)
- Scenario: Stock Adjust line 2: ItCode `Q4916` / `Q4Q4G` from the item help, Sign +, Pcs 1, GrWt 0.500, Save.
- Desktop: Counter shows `001` right after the item pick (`Q-stockadj-5-desk.png`); `MAIN_STOCK` 063/00002 sr 2: TAG_NO N, SIGN +, TR_TYPE P, NWT 0.5, FINE 0.5, TBL_CODE `001`.
- Web: Counter stays empty (`Q-stockadj-8-web.png`); `MAIN_STOCK` SAJ/00004 sr 2: TAG_NO N, NWT 0.5, FINE 0.5, TBL_CODE ''.
- Needed: the item pick on a Stock Adjust / Tag Cancel line fills the location's default counter (001) as the desktop does. Why: a stock line without a counter drops out of the Counter stock reports. Related: C4-12 (still reproduces for the counter value), U231 (only the unknown-counter help).

#### Q4-06 [U] Group: Trade Type help wording (low)
- Group Trade Type help shows `Gold / Old Gold` in title case, the desktop `GOLD / OLD GOLD` in capitals (`Q-group-help-trade-web.png`, `Q-group-2-desk.png`); the data is the web's TRAD_MAST wording. Low.

#### Q4-07 [U] Tag Print: the web grid shows four more columns (GhtWt, Touch, West%, Fine) than the Lite desktop
- Severity: low (look; the Enter walk is unaffected)
- Desktop: columns Sr, Y/N, TagNo, ItCode, Counter, Design, Size, Pcs, GrWt, NetWt, LCode, LbrRate, LbrAmt, OthAmt, Mrp, KrCode (`Q-tagprint-2-desk.png`, `Q-tagprint-4-desk.png`). Web: Sr, Y/N, TagNo, ItCode, Counter, Design, Size, Pcs, GrWt, NetWt, GhtWt, Touch, West%, Fine, LCode ... (`Q-tagprint-3-web.png`), so LbrRate, LbrAmt, OthAmt, Mrp go off the 1366 px screen. Same cause as U230 (COL_MAST hide rows) but for the Tag Print grid, which U230 does not cover.
- Needed: hide the columns the company's column setup marks N, or by default the same four as Tag Cancel.

#### Q4-08 [U] Party: the web has a "Lcs No" box that takes an Enter stop; the Lite desktop screen has none
- Severity: low
- Desktop: Company Detail walks Gst No -> Gst Type -> Pan No -> State (`Q-party-3-desk.png`, fields printed `tPanNo -> State`); no Lcs box. Web: Pan No -> Lcs No -> State (`Q-party-0-web.png`, Enter walk `Pan No, Lcs No, State`). The Jun 2026 source has `LCS_NO` but the running NextDm and its table do not (see C5 notes), so confirm which build the owner uses before removing; related to C5-21, not in the plan.
- Needed: no Lcs No stop on the Lite Party screen (hide the box like the desktop screen).

#### Q4-09 [U] Party Opening: Enter on the Cr/Dr list of Opening Amount does not move on (web); the desktop goes to Opening Gold Fine
- Severity: medium (the operator cannot walk Amount -> Gold -> Silver with Enter)
- Scenario: Party Opening, party Q4 SURESH, VchNo cell Enter, opening amount typed, Enter, Enter, Enter ...
- Desktop: VchNo cell -> Enter -> Opening Amount (`nOpAmt`) -> Cr/Dr (`cboAmt`) -> Opening Gold Fine -> Cr/Dr -> Opening Silver Fine -> Cr/Dr; save prints `Data Are Saved.` and writes OP_DATA (500 C, FINE_BAL 8.797 C) and two AC_DATA rows (`Q-partyop-3-desk.png`, `Q-partyop-5-desk.png`).
- Web: after the opening amount Enter lands on the `Opening Amount Cr or Dr` list and ten more Enters stay there (`Q-partyop-3-web.png`); the rows saved by clicking are the same as the desktop's (OP_AMT 500 C, FINE_BAL 8.797 C, ACOP AC_DATA OPENING AMOUNT cr 500 and OPENING GOLD +8.797; only OP_DATA.DATA_TRFR is `Y` on the desktop and `N` on the web).
- Needed: Enter on each Cr/Dr list moves to the next box (as `MS_*` combo handlers). Fix hint: `ac-opbl/page.tsx` select onKeyDown.

### Coverage

- Desktop sessions were short (the lock was held by Q3, then Q5, for long stretches); each menu was driven through the real keyboard on both apps, screenshots `Q-<menu>-<n>-desk.png` / `-web.png`.
- Not compared on the desktop (web or source only): Group delete refusal; Tax save and TAX_MAST/TAX_DATA rows; Address and AutoItem saved rows; Party saved row; Tag Cancel delete / edit and the Tag Stock effect; Stock Adjust delete; Tag Print Save/Delete messages (U232 fixed); Tag Print label shape on paper; Only Tag Entry save (same page as Tag Opening; tag numbers `Q4G` + location + 5 digits).
- Evidence of matches: Product (messages `Enter Product Code.`, `Please Insert Product Name ...`, `This Product Code already Exist in 'Q4 PRODUCT' Product Name...Please Change Pr Code...`, delete `Are You Sure To Delete This Record now?` / `Delete Success.` / `You Cant Delete Record This Product Use in Itme Master....`); Group row (SALE_AC 00003 vs SALES, PURC_AC 00008 vs PURCHASE: account codes differ by company data only; the help lists filter AC_GR 25 and 30 on both, `MS_GROUP.cs:2208, :2246`); Item row (UNIT_NAME `GMS` on the desktop, blank on the web because three web items have a blank unit and the desktop rule takes the first listed unit); Employee rows (DAY_HOURS 0, USER_NAME ABC on both); Party Opening rows (OP_DATA 500 C / 8.797 C, two ACOP AC_DATA legs); Item Opening rows; Tag Cancel BAR_CAN_DETL (3 g tag 016/00002: NET 3, FINE 3, LBR_RATE 450, LBR_AMT 1350 on the desktop; web TGC/00004: NET 10, FINE 10, LBR_RATE 450, LBR_AMT 4500, LBR_PRC 8 as in Q4-03).
- Tag Print label (desktop `Q-tagprint-6-desk.png` viewer; web `Q-tagprint-5-web.png`): same fields and order (tag number, `G.` gross, `N.` net, `LP:` labour rate, barcode, group code beneath); the desktop viewer worked on this build (no HRESULT 0x800A5023 seen). Web opens the labels in a new tab directly, the desktop shows the Original/Duplicate/Triplicate print menu first (View / Print / Exit).
- Lab notes: the desktop forms I used leave no tab open. The Tag Stock tab 186 and other old tabs belong to other lanes. Data left: desktop product Q4, group Q4G, items Q4916, tags Q4G00001-3 (00001 stock-adjusted out, 00003 cancelled), party 000214, employee 004/005 (blank), address (name Q4 ADDR ONE not saved on the desktop). Web: product Q4, group Q4G, item Q4Q4G, party 100221, employee 005, address, tags Q4G100001-3 (00001 cancelled, 00002 stock-adjusted out).
