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
| ExtraTran | Fine Jv Entry | C3 | Lite screens (saves pending; batch 9) | U214, U216 |
| Master | Party | C5 | Lite (partial; batch 8) | U208 |
| Master | Address | C5 | Lite (partial; batch 8) | B202 |
| Master | Product | C5 | Lite (partial; batch 8) | U201 |
| Master | Group | C5 | Lite (partial; batch 8) | B200 |
| Master | Item | C5 | Lite (partial; batch 8) | B200, B201, U200, U205 |
| Master | AutoItem | C5 | Lite (partial; batch 8) | B200 |
| Master | Employee | C5 | Lite (partial; batch 8) | — (passes) |
| Master | Tax | C5 | Lite (partial; batch 8) | — (adaptation to record: last-row Tax %) |
| Master | Party Opening | C5 | Pro-2020 (Lite desktop pending) | U207 |
| Master | Item Opening | C4 | Lite | U223 |
| Master | Tag Opening | C4 | Lite (+ spec) | U227 |
| Other | Daily Rate | C5 | Pro-2020 (Lite pending) | B200, U206, B31 note |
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
| Transaction | Sales Order | C1 | Lite (real saves) | B210, B212, B220, B221, U222, U239 |
| Transaction | Sales | C1 | Lite (real saves; + Estimate spec) | B128, B203, B213, U201, U209, U210, U238, U240, G201, G205 |
| Transaction | Sales Return | C1 | Lite (real saves, + spec) | B211, B214, B222, B223, G201, G202 |
| Transaction | Wh Sales | C2 | Lite | U221 (fixed), B219, U237 |
| Transaction | Cash Received | C3 | Lite (batch 9) | U202–U204, U211, U213–U215, U218 |
| Transaction | Cash Payment | C3 | Lite (batch 9) | as Cash Received |
| Transaction | Bank Received | C3 | Lite (batch 9) | B204 |
| Transaction | Bank Payment | C3 | Lite screens (saves pending; batch 9) | B204 |
| Transaction | Contra Entry | C3 | Lite screens (saves pending; batch 9) | U212, U214, U217 |

Status 2 Dec 20:30: Kiro usage limit reached at 20:09; the rest runs with Claude testers (same LAB.md brief): finish runs of C3 (Bank Payment, Contra, Fine Jv saves, prints) and C5 (Daily Rate, Party Opening, saved rows), then C7 re-test, C8 data parity, C6 company utilities.
re-check of screens and keys → C8 data parity replays → C6 company utilities (alone, last).
