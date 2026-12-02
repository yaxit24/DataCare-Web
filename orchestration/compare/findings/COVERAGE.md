# Win(2) desktop-vs-web coverage: the 49 Lite menus

Status: **Lite** = compared side by side on the Lite desktop (NextDm Jul 2025, from 2 Dec) · **Pro-2020** = compared on the
old Pro 2020 build (source-checked; re-run on Lite for screens/keys) · **src** = source + web only · **—** = not yet.
Rows = plan IDs filed on `main`.

| Tab | Menu | Lane | Status | Rows on main |
|---|---|---|---|---|
| Company | Company | C6 | — | |
| Company | Year Create | C6 | — | |
| Company | Balance TrFr | C6 | — | |
| Company | Books | C6 | — | |
| Company | User Create | C6 | — | |
| Company | Data Refresh | C6 | — | |
| Company | Data Backup | C6 | — | |
| ExtraTran | Approval Isu | C4 | Lite (+ spec) | B215, U224-U226 |
| ExtraTran | Approval Rtn | C4 | Lite (+ spec) | U224, U226 |
| ExtraTran | Fine Jv Entry | C3 | Pro-2020 | U214, U216 |
| Master | Party | C5 | Pro-2020 | U208 |
| Master | Address | C5 | Pro-2020 | B202 |
| Master | Product | C5 | Pro-2020 | U201 |
| Master | Group | C5 | Pro-2020 | B200 |
| Master | Item | C5 | Pro-2020 | B200, B201, U200, U205 |
| Master | AutoItem | C5 | Pro-2020 | B200 |
| Master | Employee | C5 | Pro-2020 | — (passes) |
| Master | Tax | C5 | Pro-2020 | — (adaptation to record: last-row Tax %) |
| Master | Party Opening | C5 | Pro-2020 | U207 |
| Master | Item Opening | C4 | Lite | U223 |
| Master | Tag Opening | C4 | Lite (+ spec) | U227 |
| Other | Daily Rate | C5 | Pro-2020 | B200, U206, B31 note |
| Other | Only Tag Entry | C4 | Lite | U227 |
| Other | Tag Cancel | C4 | Lite | U228-U231, U233 |
| Other | Tag Print | C4 | Lite | B216, U232 |
| Other | Stock Adjust | C4 | Lite | U228-U231, U233 |
| Other | Order Cancel | C1 | Lite | B212 (Ac Name), D10 note |
| Other | Data Import | C6 | — | |
| Report | Ledger Report | C7 | Lite (+ spec) | U234, G203 |
| Report | Stock Report | C7 | Lite | U235 |
| Report | Tag Stock | C7 | Lite (+ spec); Summ and Apr Pending re-test with dialogs answered | G204 |
| Report | Sales Report | C7 | Lite (+ spec) | none new |
| Report | Purchase Rpt | C7 | Lite | none new |
| Report | Approval Rpt | C7 | Lite | none new |
| Report | Order Report | C7 | Lite (+ spec); Making Summ re-test with dialog answered | none new |
| Report | Cash Bank | C7 | Lite (+ spec); re-run on a build with #382 | none new |
| Report | Gst Report | C7 | Lite; Gstr prints added by #382 | none new |
| Report | HuId Report | C7 | Lite | U236 |
| Transaction | Purchase | C2 | Lite (+ spec) | B205–B208, B217, U219, U220, G104, G200 |
| Transaction | Purchase Rtn | C2 | Lite | B206 (return twin), B218 |
| Transaction | Sales Order | C1 | Lite (advance posting re-check pending: desktop save was blocked by UPI_DATA) | B210, B212, U222 |
| Transaction | Sales | C1 | Lite screens; saved rows from Pro-2020 (Lite re-save pending) | B203, U201, U209, U210, B213, G201, B128 note |
| Transaction | Sales Return | C1 | Lite | B211, B214, G201, G202 |
| Transaction | Wh Sales | C2 | Lite | U221 (fixed), B219, U237 |
| Transaction | Cash Received | C3 | Pro-2020 | U202–U204, U211, U213–U215, U218 |
| Transaction | Cash Payment | C3 | Pro-2020 | as Cash Received |
| Transaction | Bank Received | C3 | Pro-2020 | B204 |
| Transaction | Bank Payment | C3 | Pro-2020 | B204 |
| Transaction | Contra Entry | C3 | Pro-2020 | U212, U214, U217 |

Running (2 Dec 18:10, web `main` 1b7f9b08): C5 masters and C3 cash/bank re-runs on Lite; C1 Lite re-run done, being filed. Queue after: C7 re-test of Tag Stock Summ / Apr Pending and Making Summ with the dialogs answered, Cash Bank on 74afeb57 → C5/C3 Lite
re-check of screens and keys → C8 data parity replays → C6 company utilities (alone, last).
