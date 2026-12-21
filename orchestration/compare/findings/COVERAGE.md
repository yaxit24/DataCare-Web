# Win(2) desktop-vs-web coverage: the 49 Lite menus

Status: **Lite** = compared side by side on the Lite desktop (NextDm Jul 2025, from 2 Dec) · **Pro-2020** = compared on the
old Pro 2020 build (source-checked; re-run on Lite for screens/keys) · **src** = source + web only · **—** = not yet.
Rows = plan IDs filed on `main`.

| Tab | Menu | Lane | Status | Rows on main |
|---|---|---|---|---|
| Company | Company | C6 | Lite (+ spec; batch 13) | U246 |
| Company | Year Create | C6 | Lite (+ spec; batch 13) | U245 |
| Company | Balance TrFr | C6 | Lite (+ spec; batch 13) | G207-G209 |
| Company | Books | C6 | Lite (batch 13) | none (rows and messages match) |
| Company | User Create | C6 | Lite (batch 13) | none (rows and messages match) |
| Company | Data Refresh | C6 | Lite (+ spec; batch 13) | none new (spec) |
| Company | Data Backup | C6 | Lite (+ spec; batch 13) | none new (spec) |
| ExtraTran | Approval Isu | C4 | Lite (+ spec) | B215, U224-U226 |
| ExtraTran | Approval Rtn | C4 | Lite (+ spec) | U224, U226 |
| ExtraTran | Fine Jv Entry | C3 | Lite (real saves; batches 9-10) | U214, U216 |
| Master | Party | C5 | Lite (batches 8, 11) | U208 |
| Master | Address | C5 | Lite (batches 8, 11) | B202 |
| Master | Product | C5 | Lite (batches 8, 11) | U201 |
| Master | Group | C5 | Lite (batches 8, 11) | B200 |
| Master | Item | C5 | Lite (batches 8, 11) | B200, B201, U200, U205 |
| Master | AutoItem | C5 | Lite (batches 8, 11) | B200 |
| Master | Employee | C5 | Lite (batches 8, 11) | — (passes) |
| Master | Tax | C5 | Lite (batches 8, 11) | — (adaptation to record: last-row Tax %) |
| Master | Party Opening | C5 | Lite (batch 11) | U207 |
| Master | Item Opening | C4 | Lite | U223 |
| Master | Tag Opening | C4 | Lite (+ spec) | U227 |
| Other | Daily Rate | C5 | Lite (batch 11) | B200, U206, B31 note |
| Other | Only Tag Entry | C4 | Lite | U227 |
| Other | Tag Cancel | C4 | Lite | U228-U231, U233 |
| Other | Tag Print | C4 | Lite | B216, U232 |
| Other | Stock Adjust | C4 | Lite | U228-U231, U233 |
| Other | Order Cancel | C1 | Lite | B212 (Ac Name), D10 note |
| Other | Data Import | C6 | source + web (desktop screen hidden for admin; spec) | none new (spec) |
| Report | Ledger Report | C7 | Lite (+ spec) | U234, G203 |
| Report | Stock Report | C7 | Lite | U235 |
| Report | Tag Stock | C7 | Lite (+ spec; re-tested) | G204, G206 |
| Report | Sales Report | C7 | Lite (+ spec) | none new |
| Report | Purchase Rpt | C7 | Lite | none new |
| Report | Approval Rpt | C7 | Lite | none new |
| Report | Order Report | C7 | Lite (+ spec; re-tested) | none new |
| Report | Cash Bank | C7 | Lite (+ spec; re-tested on #382: matches) | none new |
| Report | Gst Report | C7 | Lite (Gstr prints re-tested) | B224-B226, U244 |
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
| Transaction | Bank Payment | C3 | Lite (real saves; batches 9-10) | B204 |
| Transaction | Contra Entry | C3 | Lite (real saves; batches 9-10) | U212, U214, U217 |

Status 3 Dec 00:30: **all 49 Lite menus compared**; every lane (C1-C8) ran on the Lite desktop, the last ones with Claude testers after the Kiro limit. Batches 1-13 filed. Known limits of this laptop: desktop Crystal printing fails (print layouts compared from the source), the desktop report files are older than the Jun 2026 source (Gst prints), the Data Import desktop screen is hidden for admin.
re-check of screens and keys → C8 data parity replays → C6 company utilities (alone, last).

Verification round 1 (20 Dec, web `main` 10ac2c35): every lab row re-tested against the Lite desktop: 78 PASS, 8 PARTIAL, 1 BLOCKED, 0 FAIL ([`WIN2-VERIFY-1.md`](WIN2-VERIFY-1.md)); new rows B232-B236, U247-U248.
Verification round 2 + real data (20 Dec, web `main` 853daa9e): merges after 10ac2c35 re-tested: 18 PASS, 11 PARTIAL, 3 BLOCKED, 0 regressions; desktop confirmations U225, G111, G114, B44, B144; real 2024-25 / 2025-26 replay (aggregates only) for B29, G59, G47, G109, G207-G209 ([`WIN2-VERIFY-2.md`](WIN2-VERIFY-2.md)); new rows U249-U252, B237-B243.
Verification round 3 + real data (20 Dec night, web `main` ad98fa0c): 10 PASS, 1 PARTIAL, 8 still failing (round-2 leftovers unchanged after #470/#474); real data unchanged, B240 desktop answer ([`WIN2-VERIFY-3.md`](WIN2-VERIFY-3.md)); new rows B244, B245, U253, U254.
Final side-by-side QA part 1 (20 Dec night, web `main` ad98fa0c): Sales, Sales Return, Sales Order, Purchase, Purchase Rtn, Wh Sales, Approval Isu / Rtn end to end; 2 high (B247, B248), 9 medium/low ([`WIN2-QA-1.md`](WIN2-QA-1.md)); new rows B246-B249, U255-U261.
Final side-by-side QA part 2 (21 Dec, web `main` ad98fa0c): Cash/Bank, Contra, Fine Jv, Daily Rate, Order Cancel, all masters, openings and tag menus; books equal, no high, 4 medium + 10 low ([`WIN2-QA-2.md`](WIN2-QA-2.md)); new rows B250, B251, U262-U268.
Final side-by-side QA part 3 (21 Dec, web `main` ad98fa0c): all reports and company utilities; no high or medium, 10 low ([`WIN2-QA-3.md`](WIN2-QA-3.md)); new rows U269-U278. **All 49 Lite menus are now compared end to end on the current web.**
Verification round 4 + desktop answers + real data (21 Dec, web `main` acd11820): 28 PASS, U02 partial; U100 / MRP / B243 / U259 desktop answers; real data 2,493 differences (was 2,959) ([`WIN2-VERIFY-4.md`](WIN2-VERIFY-4.md)); new rows U279, U280, B252-B256.
