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
| Company | Company | heading on every print; GST number and state decide CGST/SGST or IGST |  | | | |
| Company | Year Create | the new year opens; numbers restart; the old year stays readable | web only | | | |
| Company | Balance TrFr | party money and fine, items, tags and orders open the new year | web only | | | |
| Company | Books | a changed serial name, default print and tax show on the next voucher |  | | | |
| Company | User Create | log in as that user: the menus and buttons a User has, and what only an Admin may open |  | | | |
| Company | Data Refresh | the check finds nothing on a clean day; a report read before and after is equal | web only | | | |
| Company | Data Backup | the file restores into an empty company with the same totals | web only | | | |
| ExtraTran | Approval Isu | tag leaves stock, shows in Approval Rpt and Tag Stock |  | | | |
| ExtraTran | Approval Rtn | tag is back and can be sold; part return asks first |  | | | |
| ExtraTran | Fine Jv Entry | fine balance of both parties; Ledger Report in fine |  | | | |
| Master | Party | the new party is found on every voucher; its mobile and GST print |  | | | |
| Master | Address | the address book entry and its labels |  | | | |
| Master | Product | the item list and tag numbers that depend on it |  | | | |
| Master | Group | grouping in Stock Report and Item |  | | | |
| Master | Item | rate, tax, labour type and stock type fill on Purchase, Sales and Tag Opening |  | | | |
| Master | AutoItem | items it creates can be bought, tagged and sold |  | | | |
| Master | Employee | picked on a bill; totals per employee in Sales Report |  | | | |
| Master | Tax | the rate on a bill, its ledger account and Gst Report |  | | | |
| Master | Party Opening | balance on the voucher screens and first line of the ledger, money and fine |  | | | |
| Master | Item Opening | Stock Report opening and the item stock label on Sales |  | | | |
| Master | Tag Opening | the tag prints, shows in Tag Stock and sells with its own figures |  | | | |
| Other | Daily Rate | the new rate fills on Sales, Order and Tag prices the same day |  | | | |
| Other | Only Tag Entry | loose stock goes down, tag stock goes up by the same weight |  | | | |
| Other | Tag Cancel | the tag cannot be sold; loose stock is right again |  | | | |
| Other | Tag Print | the label shows the figures of the tag; the number of labels asked for |  | | | |
| Other | Stock Adjust | weight change shows in Stock Report and Tag Stock |  | | | |
| Other | Order Cancel | the advance goes back; the order is closed in Order Report |  | | | |
| Other | Data Import | an imported party and item can be used at once |  | | | |
| Report | Ledger Report | every voucher of the day, running balance, drill to the voucher and back |  | | | |
| Report | Stock Report | opening + in - out = closing for each item touched |  | | | |
| Report | Tag Stock | exactly the tags that lie in the tray |  | | | |
| Report | Sales Report | bill total, tax, tender and labour of each bill of the day |  | | | |
| Report | Purchase Rpt | the same for purchases and returns |  | | | |
| Report | Approval Rpt | open and returned pieces |  | | | |
| Report | Order Report | open, sold and cancelled orders with their advance |  | | | |
| Report | Cash Bank | closing cash equals the money counted in the drawer |  | | | |
| Report | Gst Report | taxable value and tax per rate; equals the bills; export opens |  | | | |
| Report | HuId Report | HUID of pieces sold and in stock |  | | | |
| Transaction | Purchase | stock in, tags made, supplier balance, input tax |  | | | |
| Transaction | Purchase Rtn | stock out, supplier balance, tax taken back |  | | | |
| Transaction | Sales Order | advance in cash, order number on the customer copy, delivery date |  | | | |
| Transaction | Sales | stock out, all tenders, old gold, order advance, balance due, print |  | | | |
| Transaction | Sales Return | piece back in stock, refund or balance, tax taken back |  | | | |
| Transaction | Wh Sales | fine out, fine in, rate cut, balance in money and fine |  | | | |
| Transaction | Cash Received | customer balance falls, cash rises, receipt prints |  | | | |
| Transaction | Cash Payment | supplier or expense, cash falls |  | | | |
| Transaction | Bank Received | bank rises; cheque number and date |  | | | |
| Transaction | Bank Payment | bank falls; cheque number and date |  | | | |
| Transaction | Contra Entry | cash to bank and back; both books agree |  | | | |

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
