# Win(2) practical test, day P6, and lab-year Data Refresh checks R8-R10 (26-27 Dec 2026)

Practical test per [`PRACTICAL-TEST.md`](../../PRACTICAL-TEST.md) (section 3 shop day P6 "Things go wrong") on the live Lite desktop
(NextDm July 2025, company 01, 2023-24) and the lab web, and the Data Refresh > Account check (DRF-009) on the **lab** year Next23 as
the desktop stored it (invented lab data only, so voucher numbers and lab party names are shown). Asked and numbered on issue #480.
Earlier: [P1-P3 and B1-B3](WIN2-PRACTICAL-1.md), [P4-P5 and B4](WIN2-PRACTICAL-2.md).

| Run | What | Web build tested |
|---|---|---|
| P6 | shop day "Things go wrong": corrections after saving (rate, party, weight), out-of-year date, delete and re-entry, delete refusals (Purchase with a sold tag, Approval Isu after a return, Sales Order used in a sale, sale with a credit note), Credit Note import / re-import / piece without its bill, Approval Rtn of a closed issue, User old-date rule | `main` **64010193** |
| R8 | Data Refresh > Account, check only, on Next23 loaded as stored into a new empty web test company on the isolated replay cluster: Purchase Rtn, Sales Return, Order Cancel, Wh Sales Return, plus the reference families | lab build `main` **64010193** |
| R9 | the R8 "listed" vouchers outside the four refresh families: side by side, the desktop line that wrote them, money flag | lab build **64010193**, same as-stored tenant |
| R10 | R8 again on PR #604 (B289-B293, B295), same as-stored tenant, check only | PR #604 head **045ea6c10** |

The results sheet (section 4 of `PRACTICAL-TEST.md`) is filled in this PR for every menu P6 touched, and the Data Refresh line with the
lab-year check. No Apply was run anywhere; nothing was written to SQL Server; no desktop Data Refresh, Year Create or Balance TrFr.

## Summary

- **Money, stock and tax.** P6: every correction (rate 5704 -> 5800, party, weight 5 -> 6 g), the delete and re-entry and the credit
  note posted the same AC_DATA, TAX_DATA, MAIN_STOCK, ROJ_MEL_DATA and BILL_OS_DATA on both apps at every step. The day totals are
  equal apart from the recorded WEB-CHANGE: the desktop deletes a sale whose credit note stays (tag then 2 pcs, the party keeps a
  59,781 credit with no sale); the web refuses. R8-R10: no web fault in money or account on any lab-year voucher.
- **P6** (64010193), no URGENT. Equal on both apps: the out-of-year date refusal text, number reuse and DELETE_DATA after delete and
  re-entry, Credit Note import and re-import refusal, Purchase / Approval Isu delete refusals, Approval Rtn lists only open issues,
  Sales Order delete question (used in a sale), a sold tag typed into the Credit Note receive grid (P6-04, corrects the P3 note).
  Numbers and rulings (Mac):
  - P6-01 = **B296** (low-medium; the web keeps the old karigar net weight KR_NET_WT / KR_NWT after Gr Wt 5 -> 6 g on a saved sale).
    **Fixed in #599** (`4d99f7279`, one merge after the tested build 64010193); **recheck pending** (repeat the one step on a newer main).
  - P6-02 = **U331** (low; Credit Note print layout). Mobile and Other Charg are being corrected (#606). The 0.00 total and the
    missing amount in words stay different: the layout reads two fields a return leaves at 0, so the web's figures are right.
  - P6-03 = **U332** (low; Approval Rtn: Esc in the issue help leaves the web without focus). Being fixed (#606).
  - P6-05 = **U333** (low; Sales save opens the invoice at once, the desktop shows the Print Menu). Goes to Win(3) **C10** with U322.
  - User old-date rule: the web lets P1USER save an old-date Daily Rate; the desktop has no such rule by user type (by source: only
    rights and the lock date). Desktop User login not run (needs a restart).
  - LAB-SETUP (suspected): desktop Sales print View `0x800A5023` although the rpt is present (Credit Note and Wh Sales views work);
    Sales print compared on the web only. Reopen with `<` raises the known NextImage box.
- **R8** (lab build 64010193, Next23 as stored, check only): the web's posting rules give the same AC_DATA / ROJ_MEL_DATA / TAX_DATA as
  the desktop stored on its own Purchase Rtn, Sales Return and Order Cancel vouchers, but four entry gates of the check stopped 15 of
  16 listed vouchers; each gate lifted in a rolled-back probe gave an exact match. Accepted by the Mac, **fixed in #604**:
  **B289** (R8-01, Order Cancel SR_NO 0 and no book slots), **B290** (R8-02, Sales Return TAX_CODE '0'), **B291** (R8-04, Sales Return
  serial gap), **B292** (R8-05, Purchase Rtn GST on a non-T book), **B293** (R8-06, Contra HD_VCH_NO / MAIN_USER). R8-03 (day-book
  AC_NAME, July 2025 build) is a build difference. **Wh Sales Return: check-only**, company 01 has no `WH RTN` book; the book is
  not created (no voucher, Mac records why).
- **R9** (64010193): no web fault in money or account. **020/00001** is a lab half-save (missing UPI_DATA table on 2 Dec), accepted as
  **not a parity sample**. 026/00001-00002, 001/00001-00002, 010/00001, 078/00001 are 2020-build data. R9-01 = **B294** (low; the
  check pairs rows by LEDR_KEY and shows false amount changes; the web already refuses to repair an older-build year). R9-02 =
  **B295** (Party Opening: an all-zero opening expects no legs), **fixed in #604**. R9-03 (Fine Jv MAIN_USER from row 1) is a note.
- **R10** (PR #604 head 045ea6c10, same tenant): **the Mac's expectation holds.** Purchase Rtn 6 / 1 / 0 / 0, Sales Return 10 / 6 / 0 / 0,
  Order Cancel 6 / 0 / 0 / 0, Party Opening 13 / 0 / 0 / 0, Contra 6 / 1 / 0 / 0 (match / differs / missing / unverified). The only
  non-matches are build or older-build items: 048/00001 and 017/00001 (2020 build), 046/00001-00006 day-book AC_NAME (8 rows, July
  2025 build, no money). Purchase unchanged (10 differ on day-book keys only, 9 unverified); B292 on Purchase is untested (Next23 has
  no taxed bill on a non-T purchase book).
- **Lab setup.** Desktop July 2025 build and the missing NextImage database (LAB.md); the `replay_ro` login has no access to Next23, so
  R8 read it read-only through Windows authentication in rolled-back transactions.

## Lane P6

## P6: practical test, shop day P6 "Things go wrong" (Win(2), lane P6, 26-27 Dec 2026)

Desktop: NextDm Lite (Jul 2025 build), company 01, 2023-24 (DB Next23), dates 20/12/2023. Web: http://127.0.0.1:4001, main **64010193**,
company 01, 2026-27, dates 20/12/2026. Continues from P1-P5 (P1 RAMESH 000218 / 100235, P1 SHREE MAHALAXMI 000221 / 100238, item P1GLD,
P1USER). Helpers `lanes\P6\` (`d.py` + `st.py` guarded desktop, screenshots cropped above the taskbar; `dumpd.ps1` / `dumpw.cjs` one-voucher row
dumps; `sale6.mjs`, `edit6.mjs`, `del.mjs`, `srt6.mjs`, `srtdel.mjs`, `srtprt.mjs`, `wdel.mjs`, `ar6.mjs`, `user6.mjs`, `prt.mjs` web).
Screens `evidence\practical\P6-*-desk.png` / `-web.png`; rows `P6-<step>-rows-desk.txt` / `-web.txt`. Source `NextDm <FILE>.cs:<line>` =
`unified/src/csharp_nextdm/DataCareNext/`. Desktop locks 22:12-23:12, 23:27-00:14, 00:25-00:31 (LANE=P6), each released; desktop left on company
01 2023-24 main window ([`P6-main3-desk.png`](../evidence/practical/P6-main3-desk.png)). Daily Rate 20/12 saved on both first (62,000 / 75,000, `Data Are Saved.` on both).

### URGENT (money, stock or tax wrong)

**None.** Every correction (rate, party, weight), the delete and re-entry, and the credit note posted the same AC_DATA, TAX_DATA, MAIN_STOCK
(gross/net/fine), ROJ_MEL_DATA and BILL_OS_DATA on both apps at every step (dumps below). Day totals of the P6 vouchers are equal once the one
deliberate difference is set aside: the desktop let me delete sale 026/00026 whose credit note stays, the web refused SL/00034 (recorded WEB-CHANGE).
Effect of that desktop delete (not a web fault): desktop tag ORG00007 is 2 pcs in stock and P1 RAMESH keeps a 59,781 credit with no sale; web tag
ORG100015 1 pc. Only weight column that differs: KR_NET_WT / KR_NWT after a weight correction (P6-01, karigar weight, not stock gross/net).

### Results sheet (section 4 lines, commit 64010193, day P6)

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Transaction | Sales | stock out, all tenders, old gold, order advance, balance due, print | 026/00025 (credit bill P1 RAMESH, P1GLD 5 g x 5704 + L 500/g = 31,020 + GST 930.60 = 31,951), 026/00026 (tag ORG00007 59,781), 026/00027 (2 g 12,780; deleted, entered again as 00027); web SL/00033, SL/00034, SL/00035 | 64010193: PASS money/stock/tax at save and after each correction: rate 5704 -> 5800 (32,445), party 000218 -> 000221 / 100235 -> 100238 (all legs, TAX_DATA party, BILL_OS move; mobile cleared on both), weight 5 -> 6 g (38,934, labour 3,000, GST 1,134); DIFF P6-01 (KR_NET_WT/KR_NWT stay 5 on the web); out-of-year date refused with the same text on both (below) | delete + re-entry: number 00027 / 00035 reused on both, DELETE_DATA 2 rows (0 and 1) on both; delete of a sale whose return stays: desktop allows (tag twice), web refuses (WEB-CHANGE, English text); web print View of corrected SL/00033 PASS (balances "-30,440.00 Dr" / "-69,374.00 Dr" = desktop labels, minus as measured in #480 q22); desktop View `0x800A5023` (LAB-SETUP, suspected); DIFF P6-05 (web opens the invoice at once after save) | P6 PASS |
| Transaction | Sales Return | piece back in stock, refund or balance, tax taken back | Credit Note 346/00009 (import of 026/00026, 59,781); web 346/00003 (import of SL/00034) | 64010193: PASS: same `All Sales Tag In This Voucher Import?`, Net 58,040 + 1,741.20 = 59,781, Os 59,781; SL_DATA link ISU_NO/ISU_DBCD, AC_DATA 4 legs, TAX_DATA (sign -), MAIN_STOCK + equal; re-import of an imported bill refused on both with `This Sales Bill Is All ready Import...In...<no> You Cant Re Ipmport...Please Select Single Item In Receive Item...` (desktop 026/00021 -> 00008, web SL/00034 -> 00003) | piece without its bill: both accept a sold tag typed in the receive grid (P6-04, SAME); desktop Credit Note print View works now; DIFF P6-02 (print layout) | P6 PASS |
| Transaction | Purchase | delete when a tag is sold | 041/00013 (ORG00033 sold); web 041/00028 | 64010193: PASS: both refuse before any question: `You Cant Delete This Voucher Because  Tag Use in Sales Transection....` (desktop box, web banner) | — | P6 PASS |
| ExtraTran | Approval Isu | delete when returned | 018/00007; web TUR/00016 | 64010193: PASS: both `You Cant Delete this Voucher Because This Voucher Is Approval Returne....` before the question | — | P6 PASS |
| ExtraTran | Approval Rtn | issue line gone | issue 018/00008 / TUR/00017 fully returned | 64010193: PASS: issue help lists only open issues on both (columns VchNo, VchDate, PartyName, TagQty, Year, Book); typing the closed number + Enter opens the same help, no message; DIFF P6-03 (Esc from the help leaves no focus on the web) | — | P6 PASS |
| Transaction | Sales Order | delete when adjusted in a sale | 020/00009 (adjusted in 026/00022); web SOR/00013 | 64010193: PASS: both go straight to `Are You Sure To Delete This Voucher now?` (answered No on both, nothing deleted): the desktop checks only reserved tags (TR_SALE_ORD.cs:9680-9695), web the same (orderDeleteRule.ts, B264) | — | P6 PASS |
| Other | Daily Rate | old-date rule for a User | 20/12 | 64010193: PASS: P1USER on the web saved the 20/12/2026 rate on 27/12 (`Data Are Saved.`) and re-saved SL/00035 unchanged (nothing moved); desktop by source: no date rule by user type in MS_RATE / TR_SALE, only rights (USER_SET: P1USER has FRM_EDIT/DELETE/PRINT Y on all 185 menus) and LOCK_DATE (2000-04-04 on both, LAST_DAY_LOCK N) | rights texts unchanged (`You Have No Rights.....`, `You Have No Print Rights.....`, TR_SALE.cs:14905, :16126, :16253; MS_RATE.cs:1888, :1839); desktop User login not run (needs a restart) | P6 |
| Report | Ledger / Stock / Tag Stock / two sides | after the day | by SQL | PASS by SQL (table below); report screens not opened on either app (time) | — | P6 |

#### Save refuses a date outside the year (Mac `TR_SALE.cs:14891`)
- Desktop: a new Gold Tax Invoice opens on today **26/12/2026** (outside 2023-24); Save -> `You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...`, OK puts the cursor on the Print button ([`P6-a-outyear-desk.png`](../evidence/practical/P6-a-outyear-desk.png)). Typed **01/04/2024** -> same box ([`P6-a-outyear2-desk.png`](../evidence/practical/P6-a-outyear2-desk.png)).
  Note: the masked date box ignores typing while its text is selected; `{END}` + backspaces first (an operator clicks into it).
- Web: new bill opens on today 26/12/2026 (inside 2026-27, so it saves); typed **01/04/2027** -> same text as a red banner, request 400 ([`P6-a-save-first-web.png`](../evidence/practical/P6-a-save-first-web.png)). SAME (banner instead of a box, recorded style).

#### Corrections after saving (all rows `P6-a0..a3-rows-desk.txt` / `-web.txt`)
| step | SL_DATA TOT / BILL_OS | party leg Dr | sales Cr | GST Cr (CGST+SGST) | MAIN_STOCK - | KR_NWT |
|---|---|---|---|---|---|---|
| saved | 31,951 / 31,951 both | 000218 / 100235 31,951 | 31,020 | 930.60 | 1 pc 5 g, rate 5704 | 5 / 5 |
| rate 5800 | 32,445 both | 32,445 | 31,500 | 945.00 | rate 5800, amt 29,000 | 5 / 5 |
| party 000221 / 100238 | 32,445 both | moved to the new party (AC_DATA, ROJ_MEL, TAX_DATA PARTY_NAME, BILL_OS AC_CODE, MAIN_STOCK AC_CODE) | 31,500 | 945.00 | AC_CODE new | 5 / 5 |
| weight 6 g | 38,934 both | 38,934 | 37,800 | 1,134.00 | 1 pc 6 g, labour 3,000 | **6 / 5** (P6-01) |

Enter path after a corrected cell equal (rate -> ItAmt -> LType -> LbrRate -> LbrAmt -> OthAmt -> TotAmt -> Tax% -> NetAmt -> next row; weight ->
stone grid -> NetWt -> RtWith -> ...). Desktop reopen with `<` raises `Cannot open database "NextImage"` (Continue) every time (LAB-SETUP, known).

#### Delete and enter again
Desktop 026/00027 (12,780): `Are You Sure To Delete This Voucher now?` Yes -> `Delete Success.` -> the form shows **00027** again; re-entered
00027 = same rows. Web SL/00035: same question and `Delete Success.` (browser dialogs), the next new bill is **00035** again, same rows. DELETE_DATA:
2 rows on both (SR 0 bill 12,780; SR 1 line 12,408), user ABC / admin.

#### Books after the day (AC_DATA of the P6 vouchers; desktop = web, codes mapped)
| account | desktop Dr / Cr | web without SL/00034 | web with SL/00034 |
|---|---|---|---|
| P1 RAMESH 000218 / 100235 | 12,780 / 59,781.20 | 12,780 / 59,781.20 | 72,561 / 59,781.20 |
| P1 SHREE MAHALAXMI 000221 / 100238 | 38,934 / 0 | 38,934 / 0 | 38,934 / 0 |
| sales 00003 / SALES | 58,040 / 50,208 | 58,040 / 50,208 | 58,040 / 108,248 |
| GST 00085 / GST | 1,741.20 / 1,506.24 | 1,741.20 / 1,506.24 | 1,741.20 / 3,247.44 |
Both sides differ by the paise of the bills' round-off only (0.24 / 0.44, equal pattern). Stock 20/12: P1GLD -2 pcs / -8 g on both; ORG00007 day +1
(desktop, sale deleted) vs ORG100015 0 (web, sale and return): desktop tag balance 2 pcs, web 1 pc.

### Findings

#### P6-01 [B] Sales: after the gross weight of a saved bill is corrected, the web keeps the old karigar net weight
- Severity: low-medium (KR_NET_WT / KR_NWT feed karigar weight columns and reports; Stock Report gross/net/fine are right).
- Scenario: Sales SL, party P1 RAMESH, loose P1GLD 1 pc **5 g**, save (web SL/00033, desktop 026/00025). Reopen (web F1 on Voucher No, desktop `<`),
  click GrWt, type **6**, Enter along the row, Esc, Save.
- Desktop: SL_DETL.KR_NET_WT **6**, MAIN_STOCK.KR_NWT **6** (`P6-a3-rows-desk.txt`, [`P6-e3-ready-desk.png`](../evidence/practical/P6-e3-ready-desk.png)); the grid's KrNwt (cell 43) is worked out
  again from Gr Wt minus the stones' KrConWt when the row is walked (NextDm TR_SALE.cs:8545-8566; March source :10444, see B257).
- Web 64010193: KR_NET_WT **5.000**, KR_NWT **5** while ITM_GWT/NWT/FINE are 6 (`P6-a3-rows-web.txt`, [`P6-e3-ready-web.png`](../evidence/practical/P6-e3-ready-web.png)). Cause: the reopened line
  carries `karigarNetWt` from SL_DETL (`apps/api/src/modules/sales/saleRead.ts:250`), the page sends it back unchanged
  (`apps/web/app/(app)/txn/sales/page.tsx:905`), and the save uses a sent value before working it out (`sales.ts:1156`).
- Lab build July 2025: desktop 6, web 5. Edition: plain Lite Sales.
- Plan row text: "Sales edit: a changed Gr Wt (or stone weight) must re-work KR_NET_WT = Gr Wt - stones' KrConWt as the desktop walk does (TR_SALE.cs:8545-8566); the web resends the loaded karigarNetWt (page.tsx:905, sales.ts:1156): web SL/00033 keeps 5 after 5 -> 6 g."
- Verify: reopen a loose bill, change GrWt, save: SL_DETL.KR_NET_WT and MAIN_STOCK.KR_NWT equal the new net weight.

#### P6-02 [U] Credit Note print: the web layout differs from the desktop's in four places
- Severity: low (figures equal: Net 58,040, CGST 870.60, SGST 870.60, Total 59,781, Bill Outstanding 59,781 on both).
- Desktop Credit Note View of 346/00009 ([`P6-r-view-desk.png`](../evidence/practical/P6-r-view-desk.png), [`P6-r-view2-desk.png`](../evidence/practical/P6-r-view2-desk.png)): row `ORG00007 - GOLD ORNAMETNS`, Amount 57,040, **Other Charg
  blank**, Taxable 58,040; totals row Taxable **0.00**; `RUPEES : ONLY` with no words; receiver block with Address, **Mobile 9800000101, State Gujarat,
  GSTIN**; no HSN table; "Against Invoice No" blank.
- Web 346/00003 ([`P6-srtprt-pop-web.png`](../evidence/practical/P6-srtprt-pop-web.png)): Other Charg **1,000.00**, totals Taxable 58,040, amount in words, an HSN summary table, receiver name only
  (no mobile / state rows); "Against Invoice No" blank too.
- Plan row text: "Credit Note print (SalesRtn layout): desktop leaves Other Charg blank, prints 0.00 in the totals' Taxable, no amount in words, and shows Mobile/State/GSTIN of the receiver; web prints labour as Other Charg, words, an HSN table and no Mobile/State. Check the rpt and align (the figures are equal)."

#### P6-03 [U] Approval Rtn: Esc in the issue help leaves the web with no focus
- Severity: low. Desktop: blank / unknown Isu No + Enter opens the help; Esc -> cursor back in Isu No ([`P6-ar-isuhelp-desk.png`](../evidence/practical/P6-ar-isuhelp-desk.png)). Web: same help
  ([`P6-ar-isuhelp-web.png`](../evidence/practical/P6-ar-isuhelp-web.png)); Esc -> focus on the page body, typing goes nowhere until the box is clicked.
- Plan row text: "Approval Rtn issue help: Esc returns the cursor to Isu No (desktop), not to the page."

#### P6-04 [record, SAME] A piece returned without its bill: both apps accept a sold tag typed in the Credit Note's receive grid
- Correction of the P3 note: on the desktop Credit Note receive grid a typed sold tag is **accepted**. Without RecCode: TagNo ORG00007 stays, nothing
  fills ([`P6-r-nobill-desk.png`](../evidence/practical/P6-r-nobill-desk.png)). With RecCode ORG: TagNo proposes a **new** number ORG00034; typed over with ORG00007 -> Receive Item GOLD ORNAMETNS,
  weights blank ([`P6-r-nobill3-desk.png`](../evidence/practical/P6-r-nobill3-desk.png)); the save has no tag check beyond a duplicate inside the grid (TR_SALE_RTN.cs:9228-9235). (The in-stock-tag
  help P3 met, TR_SALE_RTN.cs:8477, is another box.) Not saved on the desktop (a credit-note delete can hit the NextImage half-delete, D1 lesson).
- Web: the same ([`P6-srt-nobill-walk-web.png`](../evidence/practical/P6-srt-nobill-walk-web.png)); with weights typed it saved 346/00003 (MAIN_STOCK + ORG100015, new BAR_DETL VCH_SRNO 98, AC/TAX legs
  as an imported return, `P6-srt-nobill-rows-web.txt`); deleted through the screen (`Are You Sure To Delete This Voucher now?` -> `Delete Success.`).
  Saved with no weight: `Please Insert Item Value and try`. The return with its bill then went through Import on both.
- Earlier-year tag (#571): by source only: the import reads SL_DATA/SL_DETL of the current database with the typed year (TR_SALE_RTN.cs:16420); a bill
  not found opens the bill help (:16424), so a piece of an earlier year comes back by hand entry as above. No earlier-year data on either lab copy.

#### P6-05 [U] Sales save: the web opens the invoice at once; the desktop shows the Print Menu
- Severity: low (Sales twin of P4-03). Desktop after every save and correction: Print Menu Original / Duplicate / Triplicate, View / Print / Exit
  ([`P6-a-saved-desk.png`](../evidence/practical/P6-a-saved-desk.png)). Web: banner `Saved — Voucher #33` and the invoice preview opens over the form ([`P6-a-save-only-web.png`](../evidence/practical/P6-a-save-only-web.png)).
- Plan row text: "Sales save: show the Print Menu (Original/Duplicate/Triplicate, View/Print/Exit) as the desktop does, not the invoice at once (as P4-03 for Sales Order)."

#### Delete of a sale whose return stays (recorded WEB-CHANGE, measured)
- Desktop 026/00026 (credit note 346/00009 stays): `Are You Sure To Delete This Voucher now?` Yes -> `Delete Success.` ([`P6-bdel-ask-desk.png`](../evidence/practical/P6-bdel-ask-desk.png)). After:
  MAIN_STOCK ORG00007 = purchase + and credit note + -> **2 pcs** in stock; P1 RAMESH keeps the 59,781 credit (TR_SALE.cs:16113-16205 has no check).
- Web SL/00034: same question, then `This bill cannot be deleted: its goods came back on Credit Note 00003 (book 346) of 20/12/2026. Delete that voucher
  first.` ([`P6-b-del-delask-web.png`](../evidence/practical/P6-b-del-delask-web.png)). No change proposed (recorded web change); the English wording could take the shop style.

#### Smaller observations (no plan row proposed)
- LAB-SETUP (suspected): desktop Sales View (SalesBillA4Gst, the only layout in the combo) -> `Unhandled exception ... HRESULT: 0x800A5023` (Continue)
  ([`P6-a3-view-desk.png`](../evidence/practical/P6-a3-view-desk.png)), although `C:\DataCareNextS\Report\SalesBillA4Gst.rpt` exists (08/09/2025) and Credit Note / Wh Sales views work. Sales print
  therefore compared on the web only.
- Desktop party label on the reopened bill shows the balance without this bill (`30440.00 : Dr Amt`), the bottom label keeps the old party's figure
  until saved (`80416.00 : Dr Amt` after the party change, [`P6-e2-party-desk.png`](../evidence/practical/P6-e2-party-desk.png)). Web labels not compared.
- Web Credit Note SL_DATA lacks ORNA_ISU W / MOB_ENTRY_SAVE Y (desktop has them); no posting effect.
- Web Total Pcs counts the blank row (P3-03 still, [`P6-c-delask-web.png`](../evidence/practical/P6-c-delask-web.png)).
- Desktop Credit Note bill help (S button) lists every party's bills, last row selected, and still lists a bill that is already returned (00021).
- One 403 console error on the web during the P1USER run (side request, no visible effect).

### Timings
Web (my fixed waits included): Sales page open 2.8 s incl. 1.2 s settle (**1.6 s, over 1 s**); party typed -> picked 1.1 s incl. 0.5 s wait; tag pick
1.0 s incl. 0.8 s waits; Sales save 0.13-0.27 s; reopen by F1 0.01-0.02 s; correction save (PUT) 0.18-0.21 s; Credit Note save 2.0 s incl. 2 s wait;
print View popup 3.1 s incl. 2.5 s wait. Desktop: save -> Print Menu under 1 s; reopen with `<` 4-9 s because of the NextImage error box (LAB-SETUP);
tag pick then the NextImage box; Credit Note View about 8 s.

### Data created
Desktop (Next23, 20/12/2023): RATE_MAST 20/12/2023; Sales Gold Tax Invoice 026/00025 (now P1 SHREE MAHALAXMI, 6 g x 5800, 38,934), 026/00026
(ORG00007, **deleted** after its return), 026/00027 (deleted and entered again, 12,780); Credit Note 346/00009 (ORG00007 back, 59,781, stays). Opened
without saving: Credit Note 00009/00010 tries, Approval Rtn 00008, Sales Order 00009 delete (No), Purchase 041/00013 and Approval 018/00007 deletes
(refused). Tag ORG00007 now 2 pcs in stock (desktop delete effect).
Web (tenant default, 01, 20/12/2026): RATE_MAST 20/12/2026 (re-saved by P1USER); Sales SL/00033 (now 100238, 38,934), SL/00034 (ORG100015, stays),
SL/00035 (deleted and entered again, re-saved by P1USER); Credit Note 346/00003 (a first 346/00003 without a bill saved and deleted, the second by
import of SL/00034). Refused / answered No: Purchase 041/00028, Approval TUR/00016, Sales Order SOR/00013 deletes, SL/00034 delete.

### Coverage
Done through both screens: Daily Rate; Sales (new credit bill, out-of-year date refusal, three corrections after saving with rows after each, tag bill,
delete + re-entry and number reuse, delete with a return staying); Credit Note (sold tag without bill typed, import with bill, re-import refusal, desktop
print View); delete refusals of Purchase and Approval Isu; Sales Order delete question; Approval Rtn closed-issue help; P1USER old-date save/edit on the
web; web print View of the corrected bill and the credit note. By source: desktop User old-date rule (no restart allowed), earlier-year return, desktop
save of a no-bill return. By SQL: ledgers, stock, tags, both sides. Not done: Ledger / Stock / Tag Stock / Sales Report screens, desktop Sales print
(LAB-SETUP), Approval Rtn of a line closed by a partial return through Import, page 2 of a print.

## Lane R8

## R8: Data Refresh > Account check on the lab desktop year Next23 (GitHub #480, DRF-009)

Lane R8, 26-27 Dec 2026. Lab data only (Next23 = invented lab data written by the lab desktop during the test days),
so voucher numbers, figures and the lab's made-up party codes are shown. Web code: lab build
`C:\Users\DELL\wt\lab-build\web` at main **64010193** (untouched, `git status` 0 lines; `apps/api/dist` built 26 Dec 21:55,
after the 21:45 commit). Repo `C:\Users\DELL\datacare-web` not touched.

**Short answer.** On the desktop's own Purchase Rtn, Sales Return and Order Cancel vouchers, the web's *posting rules*
give the same AC_DATA / ROJ_MEL_DATA / TAX_DATA as the desktop stored. The exceptions are one older-build voucher
(2020 build) and one July-2025 build difference that touches no money (day-book AC_NAME). But the web *check* cannot
show it for 15 of 16 listed vouchers: four entry gates in the web check stop it from building the expected rows for
normal desktop shapes:
1. Order Cancel: SR_NO 0, and the book has no BOOK_DETL slots.
2. Sales Return: TAX_CODE '0' on a non-GST return, and line serials with a gap.
3. Purchase Rtn: GST on a non-T book.

When each gate is lifted in a rolled-back probe, every one of those vouchers matches the desktop exactly. Wh Sales Return
has **0 vouchers**: company 01 has no `WH RTN` book.

### Step 1: load Next23 as stored into a new empty tenant on 55497

- Isolated PG16 cluster `realdata\pg` (127.0.0.1:55497) started with `pg_ctl start -w`.
- `prisma migrate deploy` on 55497 only: **1 pending applied** (`20261226130030_purchase_tag_employee`), 83 total
  (`realdata\out-r8-migrate.log`). `setup-pg.cjs roles` + `verify`: `{ ok: true, rls: true }`, system id unchanged.
- **`replay_ro` has no access to Next23** (`Login failed for user 'replay_ro'` on database Next23; it maps only the R24/R25
  copies). Granting it would be a write to SQL Server, so I did not. The lead can add a read-only `replay_ro` user to Next23 if
  the standard path is wanted. What I used instead: Windows auth, read-only, through a lab-only stand-in for the `mssql`
  package (`realdata\scripts\r8\fake-mssql.mjs` + one persistent `q23srv.ps1`). A Node resolve hook (`r8\hook.mjs`) wires it in
  for `integration/replay/desktop.mjs` only, so the repo is not edited. Every query must start with SELECT/WITH, is refused on
  any write keyword, and runs in a transaction that is rolled back (`ApplicationIntent=ReadOnly`).
- Load: `realdata\scripts\r8\run-n23b.sh --book 214` into tenant **`replay-next23`** (new; the oracle wipes only its own
  `replay-*` tenant), company 01, location 00, year 2023-2024. Book 214 (CONTRA JV1) has no voucher, so **nothing is
  replayed and every family is exactly as the desktop stored it**. CONTRA too, unlike runacct.sh, which replays CONTRA 017.
  Context load 3,683 rows / 64 tables, 0 refused. Date fix as in runacct (`r8\fixdates-n23.cjs`, tenant-scoped): 0 rows needed it.
- A first load (`out\n23-r8`, 23:40) caught Credit Note 346/00009 halfway through its save by lane P6 (SL_DATA without
  AC_DATA), so the check listed it as "differs". I reloaded at 23:46 (`out\n23-r8b`) and it matches. All figures below come
  from the second load.

### Step 2: Data Refresh > Account, check only (`acct-check.mjs` = `accountCheck`; no Apply anywhere)

| Family | vouchers in Next23 | total checked | match | differs | missing | unverified | listed |
|---|--:|--:|--:|--:|--:|--:|--:|
| **Purchase Rtn** (048) | 7 | 7 | 5 | 1 | 0 | 1 | **2** |
| **Sales Return** (046 + Credit Note 346) | 16 (7 + 9) | 16 | 8 | 0 | 0 | 8 | **8** |
| **Order Cancel** (081) | 6 | 6 | 0 | 0 | 0 | 6 | **6** |
| **Wh Sales Return** | **0** (no `WH RTN` book) | 0 | - | - | - | - | **0** |
| Sales (026, 032) | 30 | 30 | 0 | 28 | 1 | 1 | 30 |
| Purchase (035, 041, 043) | 19 | 19 | 0 | 10 | 0 | 9 | 19 |
| Sales Order (020) | 10 | 10 | 9 | 0 | 1 | 0 | 1 |
| Wh Sales (034) | 7 | 7 | 7 | 0 | 0 | 0 | 0 |
| Cash/Bank (001, 002, 005, 010) | 22 | 22 | 19 | 3 | 0 | 0 | 3 |
| Contra (017) | 7 | 7 | 0 | 7 | 0 | 0 | 7 |
| Fine Jv (078) | 6 | 6 | 5 | 1 | 0 | 0 | 1 |
| Party Opening | 13 | 13 | 7 | 0 | 0 | 6 | 6 |

Outputs: `realdata\n23-r8b-acct.out` (counts), `realdata\out\n23-r8b\<family>-detail.json`, side by side
`out\n23-r8b\r8-sides.json` (`r8\sides.mjs`, derive + materialize + normalise inside a transaction that is always rolled
back), probes `r8-probe-tax0.json`, `r8-probe-oc.json`, `r8-probe-oc2.json`, `r8-probe-pr.json`, `r8-probe-sr.json`.

Notation: `[key]` = LEDR_KEY after `01002023-2024<book><vch>` (`_` = the blanks of desktop `STR(SR_NO)`), account / ledger
account / Dr / Cr. FINE_WT is 0 on every row of the four families (all money rows, IT_TYPE A, SIGN blank) unless stated.

### Step 3: listed vouchers, side by side

#### Purchase Rtn (7 vouchers, 5 match: 00002-00006)

**048/00001 differs**: party Dr 55200, no tax, left open.

| | AC_DATA | ROJ_MEL_DATA |
|---|---|---|
| desktop | `[01]` 000206/00008 Dr 55200; `[03]` 00008/000206 Cr 55200 | `[01_1]` 00008/000206 Cr 55200 |
| web expected | `[01]` 000206/00008 Dr 55200; `[11]` 00008/000206 Cr 55200 | `[01_1]` 00008/000206 Cr 55200; `[05]` 000206/00008 Dr 55200 |

Cause: **older-build data (2020 build)**. Lane C2 saved it before the 2 Dec switch to NextDm. C2.md:55: "the 1-row result
came from the 2020 build". The Lite NextDm vouchers 048/00002-00006 have `[11]` + `[05]` and match. Current source:
`Ac_Ledr.cs:520-529` (`MsPurcWithLbr` N gives leg `'11'` NET_AMT; `'03'` is only in the UAE branch, `:487-517`) and
`Ac_Rojmel.cs:781` (row `'05'` when BILL_OS <> 0); web `purchaseReturnPosting.ts` (B42 port). Same money; only the key and
the missing party day-book row differ. Not a web fault.

**048/00007 unverified**: GST 1695.75 on non-tax book 048 (BOOK_TYPE F), labour 3825, left open. Reason:
`unsupported tax-register book coverage: Purc_Rtn_GST requires BOOK_TYPE T`.

| | AC_DATA | ROJ_MEL_DATA | TAX_DATA |
|---|---|---|---|
| desktop | `[01]` 000219/00008 Dr 58221; `[11]` 00008/000219 Cr 56525; `[14]` 00085/000219 Cr 1695.75 | `[01_1]` 00008 Cr 56525; `[03]` 00085 Cr 1695.75; `[05]` 000219 Dr 58221 | none |
| web expected | none (refused at the gate) | none | none |
| probe without the gate | identical to desktop | identical | none (identical) |

Cause: **web check gate**, `web/apps/api/src/modules/purchase/purchaseReturnRefresh.ts:76-77`. The desktop posts the tax leg
and the tax day-book row whatever the book type (`Ac_Ledr.cs:532`, `A.TAX_AMT <> 0`; `Ac_Rojmel.cs:777`). Only the GST
register needs `B.BOOK_TYPE = 'T'` (`Ac_Tax.cs:229-250`). The web builders already leave TAX_DATA empty on this book, so
the gate is the only thing in the way (probe `r8\probe-purchaseReturnRefresh.mjs`, lab copy of the dist file with that
`return refuse(...)` removed: `compare` empty). Not a money difference.

#### Sales Return (16 vouchers, 8 match: Credit Note 346/00001-00007 and 346/00009, incl. GST local and labour)

**046/00001-00007 unverified (7)**: no GST, book 046 BOOK_TYPE F, `SL_DATA.TAX_CODE = '0'`, TAX_PRC 0, TAX_AMT 0. Reason:
`tax code is not configured: 0`. TAX_MAST company 01 has `00`, `01`, `02`, `10`... but no `0`. The desktop stores `'0'` on
its non-GST returns. Web: `saleReturnRefresh.ts:130-134` calls `resolveTaxPolicyTx` with TAX_CODE '0' even when TAX_AMT is 0,
and `taxPolicy.ts:128-133` throws, so `accountRefresh.ts:303-310` turns it into "unverified".

Probe (rolled back): a TAX_MAST row `0` cloned from `00` is added only inside the transaction. Then all 7 derive, and **AC_DATA
is identical on all 7**:

| vch | desktop AC_DATA = web expected (probe) | ROJ_MEL_DATA difference |
|---|---|---|
| 00001 (cash refund 16500, labour 4500) | `[01_1]` 000203/00003 Cr 16500; `[02_1]` 00003/000203 Dr 16500; `[24]` 000203/00001 Dr 16500; `[25]` 00001/000203 Cr 16500 | `[02_1]` AC_NAME desktop '' / web 'C1 RAMESH' |
| 00002 (sale 6450 + return 12900, cash 6450) | `[01_1]` Cr 12900; `[02_1]` Dr 12900; `[03_1]` 000203/00003 Dr 6450; `[04_1]` Cr 6450; `[24]` Dr 6450; `[25]` Cr 6450 | `[02_1]` AC_NAME '' / 'C1 RAMESH' |
| 00003 (2 lines, cash 25800) | `[01_1]`, `[01_2]` Cr 12900 each; `[02_1]`, `[02_2]` Dr 12900 each; `[24]` Dr 25800; `[25]` Cr 25800 | `[02_1]`, `[02_2]` AC_NAME '' / 'C1 RAMESH' |
| 00004 (left open, RTN_BILL_OS 64500) | 000209: `[01_1]` Cr 64500; `[02_1]` Dr 64500 | `[02_1]` AC_NAME '' / 'C8 KUMAR' (`[01]` party row 64500 equal) |
| 00005 (2 lines, cash 102172) | 000212: `[01_1]` 64500, `[01_2]` 37672 Cr; `[02_x]` Dr; `[24]`/`[25]` 102172 | `[02_1]`, `[02_2]` AC_NAME '' / 'Q1 RAMESH' |
| 00006 (left open 24032) | 000215: `[01_1]` Cr 24032; `[02_1]` Dr 24032 | `[02_1]` AC_NAME '' / 'W1 KAPADIA' |
| 00007 (issued line only, labour 25000, BILL_OS 25000) | `[03_1]` 000203/00003 Dr 25000; `[04_1]` Cr 25000 | none: fully equal |

(The full keys in `r8-probe-tax0.json`; amounts on 00002-00006 are on the same accounts as shown for 00001.)
Day-book AC_NAME cause: **build difference (lab build July 2025)**. The March source writes the party name on the return-line
row (`Ac_Rojmel.cs:590`, `F.AC_NAME`, F = SL_DATA). The July 2025 NextDm wrote ''. The web follows March
(`saleReturnPosting.ts`, metal row `AC_NAME: h.AC_NAME`). No money. So even with the tax-code gate fixed, these 6 would show
as "differs" on day-book AC_NAME only, until the July data is treated as a build difference.

**346/00008 unverified**: IGST Credit Note (P3), two tags imported and row 1 removed, so the only return line has
**SR_NO 2**. Reason: `older shape: missing details, conflicting identity or non-contiguous serials`.

| | AC_DATA | ROJ_MEL_DATA | TAX_DATA |
|---|---|---|---|
| desktop | `[01_2]` 000207/00003 Cr 75663; `[02_2]` 00003/000207 Dr 75663; `[12]` 000207/00085 Cr 2269.89; `[13]` 00085/000207 Dr 2269.89 | `[01]` 000207 Cr 77933; `[02]` Dr 75663; `[11]` 00085 Dr 2269.89 | SR 3, code 10, 3 %, 2269.89, TOT 77933 |
| web expected | none (refused) | none | none |
| probe, serial rule relaxed to SR_NO >= 1 | identical | identical | identical |

Cause: **web check gate**, `saleReturnRefresh.ts:113-120` (`shaped`: SR_NO must be 1..n). The desktop keeps the grid's
serial after a row is removed (`TR_SALE_RTN`, "This Row Record will Removed permantley ?" in P3) and keys its legs by
`STR(SR_NO)` (`Ac_Ledr.cs:1321-1396`). Probe `r8\probe-saleReturnRefresh.mjs`. Not a money difference.

#### Order Cancel (6 vouchers, all unverified)

Reason on all 6: `older shape: missing or repeated serials`. **Every desktop Order Cancel stores `SL_ORD_ADJ.SR_NO = 0`**:
`TR_SL_ORD_ADJ.cs:3526-3582` (both sources) never sets SR_NO, so the column default 0 stays, and `Ac_Ledr.cs:928-937` /
`Ac_Rojmel.cs:392-400` key by `STR(0)`. The web check demands SR_NO >= 1 (`orderCancelRefresh.ts:60-64`). The web writer
writes `i + 1` (`orderCancel.ts:758`).

Probe 1 (serial rule relaxed, `r8\probe-orderCancelRefresh.mjs`) hits the **next gate**: `cash account not settled ... the
web to slot 1 (none)` / `kasar account not settled: SL_ORD_ADJ does not store it (desktop 00042) and slot 2 is not usable`.
Desktop book 081 has **no BOOK_DETL rows**, because the desktop uses the literals `00001` and `00042` (`Ac_Ledr.cs:934-937`,
`Ac_Rojmel.cs:396`). The web check reads book slots 1 and 2 (`orderCancelRefresh.ts:74-112`).
Probe 2 (also adds BOOK_DETL 081 slot 1 = 00001 and slot 2 = 00042 inside the rolled-back transaction): **all 6 identical**:

| vch | desktop AC_DATA = web expected (probe 2) | desktop ROJ_MEL_DATA = web expected |
|---|---|---|
| 00001 (order 020/00001, refund 5000 cash) | `[_001]` 000203/00001 Dr 5000; `[_002]` 00001/000203 Cr 5000 | `[01_0]` 000203/00001 Dr 5000 |
| 00002 (020/00002, 5000) | same shape, 5000 | `[01_0]` Dr 5000 |
| 00003 (020/00006, 1500) | same shape, 1500 | `[01_0]` Dr 1500 |
| 00004 (020/00007, paid 1100, kasar -100) | `[_001]` Dr 1100; `[_002]` Cr 1100; `[_003]` 000203/00042 Dr -100; `[_004]` 00042/000203 Cr -100 | `[01_0]` Dr 1100; `[03_0]` Dr -100; `[04_0]` 00042 Cr -100 |
| 00005 (020/00008, paid -200, kasar 1200) | `[_001]` Dr -200; `[_002]` Cr -200; `[_003]` Dr 1200; `[_004]` Cr 1200 | `[01_0]` Dr -200; `[03_0]` Dr 1200; `[04_0]` Cr 1200 |
| 00006 (020/00010, party 000221, paid 4800, kasar 200) | `[_001]` 000221/00001 Dr 4800; `[_002]` Cr 4800; `[_003]` 000221/00042 Dr 200; `[_004]` Cr 200 | `[01_0]` Dr 4800; `[03_0]` Dr 200; `[04_0]` Cr 200 |

Cause: **web check gates** (serial and account source). The posting rule (`orderCancelPostings`) equals the desktop,
including negative refund and negative kasar.

#### Wh Sales Return: no voucher

Company 01 has no book with MAIN_BOOK `WH RTN` in BOOK_DATA or BOOK_DETL (only 034 WH SALES, outward). RATE_CUT_DATA holds
only book 034 (7 vouchers). `Wh_Sales_Rtn_Ledr` reads `B.MAIN_BOOK IN ('WH RTN') AND B.BOOK_INOUT = 'I'` (`Ac_Ledr.cs:780-839`).

### Step 4: missing kinds (Do NOT create; lead schedules on the desktop, P6 holds it)

- **Wh Sales Return: 0 (< 3).** All kinds are missing. A `WH RTN` inward book is needed first (desktop Books), then: with GST
  and without, settled in cash and left open, one with a labour amount (and one with a metal/fine leg, IT_TYPE G).
- Purchase Rtn (7, 3 or more): missing **settled in cash / cheque / card** (all 7 are left open, CASH/CHQ/CARD 0), **GST on a
  tax book** (no BOOK_TYPE T purchase-return book is used; 049/103 empty), **IGST**, kasar. Present: no GST, GST local on F
  book (00007), labour (00002 1000, 00006 6330, 00007 3825), gold-fine only (00005, AC `[26]` fine 10 G).
- Sales Return (16): missing **GST return refunded in cash** (all cash refunds are on non-GST book 046; all GST ones are left
  open), **cheque / card / kasar refunds**. Present: no GST cash (046/00001-3, 5), no GST open (046/00004, 6), GST local open
  (346/00002-5, 9), IGST open (346/00008), labour (most), sale-side line (046/00007, 346/00001, 6, 7).
- Order Cancel (6): missing **refund to a non-cash account** (every PAID_AC is 00001, so the day-book row `02` path,
  `Ac_Rojmel.cs:396` `PAID_AC <> '00001'`, is not exercised), **several orders in one voucher** (SR_NO matters), **gold order**
  (ORD_GOLD). Present: cash refund, positive and negative kasar, negative refund.

### Reference families (counts above; one-line causes, not analysed in depth)

- Sales 28 differs / 1 missing / 1 unverified: leg and day-book row keys (AC_DATA keys 02/03/05-07/15-22 vs 01/08/09/17/18/
  25-34; ROJ 04 vs 05 etc.). Known build differences (day-book row keys, Oth Amt rows, member commission), plus changed
  CR/DR/AC_CODE on 2 vouchers, not analysed here.
- Purchase 10 differs: ROJ_MEL_DATA row keys only (08 to 13 ×10, 03 to 06 ×9): day-book row keys, build difference.
  9 unverified (8 `linked-to-sale or partial/stray SL_BILL reference outside CON PUR`, 1 `older shape: unsupported ledger numbering`).
- Sales Order 1 missing: 020/00001 has no AC_DATA on the desktop at all (0 rows; likely 2020-build save, not proven).
- Cash/Bank 3 differs: 001/00001-00002 day-book AC/LD swapped (B269 cash day-book order, older build). 010/00001 kasar 20
  on keys 05/06 vs web 900 on 00075 keys 09/10 (C3 lane, likely 2020-build data, not proven).
- **Contra 7/7 differs** (as stored for the first time; R24 runs replayed contra, so this was never seen): on every leg,
  AC_DATA.HD_VCH_NO desktop `0000n` vs web `00000`, and MAIN_USER `ABC` vs ''. The desktop copies `A.HD_VCH_NO` and
  `A.MAIN_USER` from CONTRA_DATA (`Ac_Ledr.cs:842-844`). The web `contraLedger` gets neither (`finance/contra.ts:301`),
  so `posting.ts:310` fills `'00000'`. Plus 017/00001 IT_DESC '' vs text (likely 2020-build data). No money, but Contra is a
  verified family with Apply available: an Apply would rewrite HD_VCH_NO/MAIN_USER on desktop-written contras.
- Fine Jv 1 differs: 078/00001 IT_DESC '' vs text and MAIN_USER null vs '' (C3 lane, likely 2020-build data).
- Party Opening 6 unverified: carried openings (DATA_TRFR Y) with no legs.

### Findings (for the lead to number)

#### R8-01 [B] Data Refresh > Account > Order Cancel: every desktop Order Cancel is "unverified" (SR_NO 0, no book slots)
- Severity: low (no money; the check can never verify or repair a desktop-written cancel)
- Desktop: SL_ORD_ADJ.SR_NO is never set (`TR_SL_ORD_ADJ.cs:3526-3582`, March and June sources), so it stays 0 and the legs
  are keyed `STR(0)+'01'..'04'`. Refund and kasar accounts are the literals 00001 / 00042 (`Ac_Ledr.cs:928-937`,
  `Ac_Rojmel.cs:392-400`), and book 081 has no BOOK_DETL rows.
- Web: `orderCancelRefresh.ts:60-64` refuses SR_NO < 1. `:69-104` needs book slots 1/2.
- Proof: Next23 081/00001-00006. With both gates relaxed (rolled-back probe), all 6 match exactly (table above).
- Needed: accept SR_NO 0 (several rows of one voucher may all be 0: pair by row order), and take 00001 / 00042 when the
  book has no slots, as the desktop does.

#### R8-02 [B] Data Refresh > Account > Sales Return: non-GST desktop returns are "unverified" (`tax code is not configured: 0`)
- Severity: low (no money). 7/7 desktop returns on book 046.
- Desktop stores TAX_CODE '0' / TAX_PRC 0 / TAX_AMT 0 on a non-GST return. TAX_MAST has no code '0'. `SaleReturn_Ledr`
  posts no tax leg when TAX_AMT = 0.
- Web: `saleReturnRefresh.ts:130-134` resolves the tax policy for every return. `taxPolicy.ts:128-133` throws.
- Proof: probe with TAX_MAST '0' cloned from '00' (rolled back): AC_DATA identical on 7/7, ROJ_MEL_DATA identical apart from
  AC_NAME on 6 (R8-03).
- Needed: skip tax resolution (or accept an unknown code) when TAX_AMT is 0 on a non-T book.

#### R8-03 [build difference, no finding] Sales Return day-book return-line AC_NAME: July 2025 build '' vs March source party name
- `Ac_Rojmel.cs:590` (`F.AC_NAME`, F = SL_DATA) vs stored ''. The web follows March. Lab build July 2025. Listed so the Mac can
  treat it as a build difference: 6 vouchers, 9 rows, no money.

#### R8-04 [B] Data Refresh > Account > Sales Return: a return whose only line kept SR_NO 2 is "unverified"
- Severity: low. 346/00008 (P3 Credit Note, IGST 2269.89): the desktop keeps the serial after "Removed permantley". The web
  gate `saleReturnRefresh.ts:113-120` requires 1..n. With the rule relaxed (probe), AC_DATA, ROJ_MEL_DATA and TAX_DATA are
  identical. Needed: accept distinct serials >= 1 with gaps; keys already follow STR(SR_NO).

#### R8-05 [B] Data Refresh > Account > Purchase Rtn: GST on a non-tax book refused (`Purc_Rtn_GST requires BOOK_TYPE T`)
- Severity: low. 048/00007 (P3, tax 1695.75 on book 048 BOOK_TYPE F): the desktop posts tax leg `[14]` and day-book row `[03]`
  (`Ac_Ledr.cs:532`, `Ac_Rojmel.cs:777`) and no TAX_DATA (`Ac_Tax.cs:229-250` needs T). Web gate
  `purchaseReturnRefresh.ts:76-77`. Without it (probe) all three tables are identical. Needed: drop the gate (only the GST
  register depends on BOOK_TYPE T, and the builders already handle that).
- Note: the same gate exists for Purchase (`purchaseRefresh.ts:93`); Next23 has no such purchase to test.

#### R8-06 [B] Data Refresh > Account > Contra: desktop-written contras differ on HD_VCH_NO / MAIN_USER (as-stored, 7/7)
- Severity: low (no money; but Contra has Apply available, and Apply would rewrite those columns).
- Desktop `Ac_Ledr.cs:842-844` copies CONTRA_DATA.HD_VCH_NO / MAIN_USER into AC_DATA. Web `contraLedger` (`finance/contra.ts:301`)
  does not pass them, so `posting.ts:310` gives '00000' and MAIN_USER is blank. Fine Jv carries them (5/6 match).
- Needed: pass hiddenVoucherNo / mainUser into the contra AC_DATA lines as for Fine Jv.

### Coverage
- Next23 loaded as stored into new tenant `replay-next23` on 55497 (twice; the second load is used). Account check of 12
  families: done, check only.
- Side by side for every listed voucher of the four families: done (`r8-sides.json`). Probes (all inside rolled-back
  transactions on the isolated test tenant; lab-only copies of three dist derive files under `realdata\scripts\r8\`): tax code 0,
  order-cancel serial + book slots, purchase-return BOOK_TYPE gate, sales-return serial gap.
- Not done: Wh Sales Return (no voucher, no book). Reference families: counts only, with one-line causes.
- Never run: any Apply, Data Refresh / Year Create / Balance TrFr on the desktop. No SQL Server write (`replay_ro` not granted;
  Windows auth SELECT only, rolled back). Nothing written to 55470, tenant default, `C:\DataCareNextS\SqlData\` or any repo.
  No desktop GUI used.

### Wrap-up
Cluster 55497 stopped (`pg_ctl stop -m fast`; status: no server running). Lab build and repo untouched (`git status` 0 lines each). No stray query-server process; shim temp folders removed.

## Lane R9

## R9: the R8 "listed" vouchers that are not the four refresh families: side by side and cause

Lane R9, 27 Dec 2026. Follow-up to R8 (`findings\R8.md`). Lab data only (Next23 = invented lab data), so voucher
numbers, figures and lab party names are shown. Web code: lab build `C:\Users\DELL\wt\lab-build\web` main 64010193
(same as R8, untouched). Desktop source: `unified\src\csharp_nextdm\DataCareNext\` (March 2026). Repo not edited.

### Method
- Cluster 55497 started (`pg_ctl start -w`). R8's tenant **`replay-next23` was still present** (AC_DATA 439 rows), so no reload.
- `realdata\scripts\r9\sidesfull.mjs` = R8's `sides.mjs` + the full stored and expected rows (derive + materialize +
  normalise in a transaction that is always rolled back). Output `realdata\out\n23-r8b\r9-full.json` (and `r9-sides.json`).
- `realdata\scripts\r9\match.cjs` pairs stored and expected rows by **account, ledger account, Dr, Cr, fine**, NOT by
  LEDR_KEY, and lists every other column that differs. (The web check `compareTable`, `utilities/accountRefreshCompare.ts:137-160`,
  pairs by LEDR_KEY. When the keys are numbered differently it pairs two unrelated legs and reports them as a "changed"
  amount/account. That is where R8's "changed CR/DR/AC_CODE" on Sales and the "kasar 20 vs 900" on 010/00001 came from.)
- Save build from the lane notes and the row times: the lab switched from the 2020 Pro build to NextDm (July 2025) at
  **2 Dec 00:05** (LAB.md). The missing NextDm tables (UPI_DATA etc.) were created at **2 Dec 02:55** (LAB.md).
- Check only. No Apply. No SQL Server access was needed (everything comes from the as-stored tenant). Nothing written to 55470,
  tenant default or `C:\DataCareNextS\SqlData\`.

### MONEY / ACCOUNT FLAGS (top)
1. **Sales Order 020/00001: money differs.** Desktop has no AC_DATA and no ROJ_MEL_DATA. The web expects party
   000203 Cr 5000 / cash 00001 Dr 5000 and a day-book row of 5000. Cause: **LAB-SETUP, half-saved voucher (proven)**, not
   a posting rule. The web's expected rows are the source's rows. The desktop party ledger of C1 RAMESH also has the Order
   Cancel 081/00001 refund Dr 5000 without the advance Cr 5000, so on the desktop that party is 5000 off.
2. **Day-book (ROJ_MEL_DATA) account swapped, same amount**, older 2020 build only: 001/00001, 001/00002 (cash book row
   AC 00001 / LD party vs web AC party / LD 00001), and 026/00001, 026/00002 (sale-line row AC party / LD 00003 vs web
   AC 00003 / LD party). The Lite (NextDm) vouchers of the same kinds have the web's account order.
3. **No amount and no account differs in AC_DATA on any listed voucher apart from 020/00001.** R8's "changed amount or
   account" on 026/00001, 026/00002, 010/00001 (and 026/00010 in ROJ) are key-pairing artefacts of the check (see Method).
4. Not money: 010/00001 AC_DATA.CLR_DATE null on the desktop vs 2023-12-08 on the web (bank reconciliation date, 2020 build).

### 1. Sales: 026/00001 and 026/00002 (the 2 with "changed amount or account"), plus 026/00010

Saved **on 1 Dec by the 2020 Pro build** (C1.md:5 and :198: "026/00001, 026/00002 (written on 1 Dec by the old Pro build)";
C1-VERIFY.md:20). Notation `[key]` = LEDR_KEY tail after `01002023-2024026`.

**026/00001** (C1 RAMESH, GST 1920, card 10000, cash 55900, kasar 20, discount 500)

| leg | desktop AC_DATA as stored | web expected | equal? |
|---|---|---|---|
| party bill | `[0000101]` 000203/00003 Dr 66420 | `[0000101]` same | yes |
| sale | `[0000102]` 00003/000203 Cr 64500 | `[0000108]` same | key only |
| GST | `[0000103]` 00085/000203 Cr 1920 | `[0000109]` same | key only |
| card | `[0000107]` 000203/00040 Cr 10000; `[0000108]` 00040/000203 Dr 10000 | `[0000117]` / `[0000118]` same | key only |
| cash | `[0000115]` 000203/00001 Cr 55900; `[0000116]` 00001/000203 Dr 55900 | `[0000125]` / `[0000126]` | key only |
| kasar | `[0000119]` 000203/00057 Cr 20; `[0000120]` 00057/000203 Dr 20 | `[0000131]` / `[0000132]` | key only |
| discount | `[0000121]` 000203/00076 Cr 500; `[0000122]` 00076/000203 Dr 500 | `[0000133]` / `[0000134]` | key only |

ROJ_MEL_DATA: desktop `[0000101_1]` **000203/00003** Cr 64500 vs web `[0000102_1]` **00003/000203** Cr 64500 (account
swapped, key 01 vs 02). Other rows equal apart from keys (GST 04/05, card 08/17, kasar 09/18, discount 11/20).
TAX_DATA: 2 rows, equal (code 10, 1.5 % + 1.5 %, 960 + 960).

**026/00002** (C1 PUNE, IGST 960, cheque 3000, cash 29960)

| leg | desktop | web expected |
|---|---|---|
| party bill | `[0000201]` 000204/00003 Dr 32960 | `[0000201]` same |
| sale | `[0000202]` 00003/000204 Cr 32000 | `[0000208]` same |
| IGST | `[0000203]` 00085/000204 Cr 960 | `[0000209]` same |
| cheque | `[0000205]` 000204/00075 Cr 3000; `[0000206]` 00075/000204 Dr 3000 | `[0000215]` / `[0000216]` same |
| cash | `[0000215]` 000204/00001 Cr 29960; `[0000216]` 00001/000204 Dr 29960 | `[0000225]` / `[0000226]` same |

ROJ: desktop `[0000201_1]` **000204/00003** Cr 32000 vs web `[0000202_1]` **00003/000204** Cr 32000. GST row 04 vs 05,
cheque 07 vs 16, same amounts. TAX_DATA 1 row SR 3 IGST 960, equal.

- Desktop source (March): `Ac_Ledr.cs:92` leg `'08'` sale Cr NET_AMT (BOOK_DETL slot 1), `:94` `'09'` tax, `:116/118`
  `'15'/'16'` cheque, `:120/122` `'17'/'18'` card, `:139/141` `'25'/'26'` cash, `:151/153` `'31'/'32'` kasar,
  `:155/157` `'33'/'34'` discount. `Ac_Rojmel.cs:49` sale-line row `'02'+STR(SR_NO)`, **AC D.SALE_AC, LD A.AC_CODE**.
- Web: `sales/saleLedger.ts:37-71` (`SALE_LEG`, the same numbers 01/08/09/15-18/25/26/31-34); day book
  `sales/salePosting.ts:308` -> `shared/rojmel.ts:42-51` (ITEM row '02', sale account first).
- Lite NextDm data matching the web: **026/00010** (saved 15 Dec on NextDm). AC_DATA keys 01/08/09/17/18/25/26 and accounts
  **identical to the web** (7/7 legs). Its ROJ sale-line row is 00003/00045 (web order), key 01 vs web 02 (the known
  July-2025 day-book key difference, LAB.md:50). Its "changed" ROJ entry in R8 (key 04: 00085 Cr 180 vs 00045 Cr 1000) is
  a pairing artefact: matched by account, every row is equal.
- **Classification: 026/00001, 026/00002 = (b) desktop older build** (2020 key scheme 02/03/07/08/15/16/19-22 and the
  swapped day-book sale row). AC_DATA money and accounts are equal; the "changed amount/account" is the check pairing by key.
  026/00010 = (c) July 2025 build difference (day-book row keys only).

### 2. Cash/Bank: 001/00001, 001/00002, 010/00001

All three were saved by lane C3 in its **first session on 1 Dec (2020 Pro build)**: C3.md:3-5 and :258 ("CASH_DATA 001
vouchers 00001, 00002; ... 010 voucher 00001 (900.00, kasar 20.00)"). Its Lite re-run is dated 2 Dec from 18:10 (C3.md:187).

**001/00001** (Cash Received 1000, C3 RAMESH)

| | desktop | web expected |
|---|---|---|
| AC_DATA | `[00001_1 01]` 000201/00001 Cr 1000; `[02]` 00001/000201 Dr 1000 | identical |
| ROJ_MEL_DATA | `[0000101_1]` **00001/000201** Cr 1000 | `[0000101_1]` **000201/00001** Cr 1000 |

**001/00002** (2 lines: 1500 kasar 50, 700)

| | desktop | web expected |
|---|---|---|
| AC_DATA | `101` 000201/00001 Cr 1500; `102` 00001/000201 Dr 1500; `103` 000201/00057 Cr 50; `104` 00057/000201 Dr 50; `201` 000202/00001 Cr 700; `202` 00001/000202 Dr 700 | identical (6/6) |
| ROJ_MEL_DATA | `01_1` **00001/000201** Cr 1500; `01_2` **00001/000202** Cr 700; `02_1` 000201/00057 Cr 50; `03_1` 00057/000201 Dr 50 | `01_1` **000201/00001** Cr 1500; `01_2` **000202/00001** Cr 700; kasar rows identical |

- Desktop source: `Ac_Rojmel.cs:181` Cash_Rojmel row `'01'`: **AC A.AC_CODE (party), LD B.AC_CODE (cash)**, Cr REC_AMT.
  AC_DATA `Ac_Ledr.cs:567/569` (legs 01/02), `:571/573` (kasar 03/04).
- Web: `finance/cashBankLegs.ts:375` (`CASH_ROWS` receipt `type '01', ac 'party', ld 'settle'`), `:82-160` legs.
- Lite data matching the web: 001/00003-00007 (Lite, incl. C3's re-run 001/00003 with kasar 30) are all "match" in R8.
- **Classification: (b) desktop older build** (2020 build wrote the cash account as AC on the cash day-book row). R8 had
  already tied it to B269 (cash day-book order). Money equal; day-book account swapped (flag 2).

**010/00001** (Bank Payment 900, kasar 20, C3 SURESH; desc `C3 BP ONE`)

| leg | desktop | web expected |
|---|---|---|
| party Dr | `[00001_105]` 000202/00075 Dr 900 | `[00001_107]` same |
| bank Cr | `[106]` 00075/000202 Cr 900 | `[108]` same |
| party kasar Dr | `[107]` 000202/00042 Dr 20 | `[109]` same |
| kasar Cr | `[108]` 00042/000202 Cr 20 | `[110]` same |
| CLR_DATE (all 4) | **null** | 2023-12-08 (= CASH_DATA.CLR_DATE) |
| ROJ_MEL_DATA | `05_1` 900 Dr, `06_1` 900 Cr, `07_1` 20 Dr (`KSR - C3 SURESH`), `08_1` 20 Cr | `07_1`, `08_1`, `09_1`, `10_1`: same accounts, amounts and names |

- R8's "kasar 20 on 05/06 vs web 900 on 00075 keys 09/10" is a pairing artefact: desktop key 107 is the kasar leg and web key
  107 is the payment leg. Matched by account, all 4 legs and all 4 day-book rows are equal; IT_DESC and AC_NAME are equal too.
- Desktop source: `Ac_Ledr.cs:599/601` payment legs `'07'/'08'`, `:603/605` kasar `'09'/'10'`, **CLR_DATE = A.VCH_DATE** on
  every Bank_Ledr leg; `Ac_Rojmel.cs:207-213` rows 07-10 (`'KSR - '+AC_NAME` on 09/10).
- Web: `finance/cashBankLegs.ts:164-270` (`BANK_LEGS` payment 07-10), `:390-403` (`BANK_ROWS`), CLR_DATE `:288-306`.
- Lite data matching the web: **010/00002** (C3's Lite re-run, same shape: 900-type payment with kasar 20): keys 107-110,
  CLR_DATE 2023-12-09 filled, "match" in R8.
- **Classification: (b) desktop older build** (2020 key scheme 05-08 and no CLR_DATE). No money or account difference.

### 3. Fine Jv 078/00001

Saved by C3 on 1 Dec (2020 build): C3.md:258 ("CONTRA_DATA 078 (Fine Jv) voucher 00001 (5.500 g gold)"); row time 21:49 on
the voucher date = the 1 Dec session (C3.md:152 shows the Fine Jv screen at 21:43 on 01/12/2026).

| leg | desktop AC_DATA | web expected |
|---|---|---|
| `[00001_103]` | 000202/000201 fine 5.5 G sign + ; IT_DESC **''**; MAIN_USER **null** | same fine/accounts; IT_DESC **'C3 FJ ONE B'**; MAIN_USER **''** |
| `[00001_204]` | 000201/000202 fine 5.5 G sign - ; IT_DESC **''**; MAIN_USER **'ABC'** | same; IT_DESC **'C3 FJ ONES A'**; MAIN_USER **''** |
| ROJ_MEL_DATA | `01_1` 000202/000201, `02_2` 000201/000202 | identical |

- CONTRA_DATA as stored: SR 1 IT_DESC `C3 FJ ONE B`, MAIN_USER **null**; SR 2 IT_DESC `C3 FJ ONES A`, MAIN_USER `ABC`.
- Desktop source: `Ac_Ledr.cs:846/848` (Contra_Ledr fine legs 03/04): IT_DESC = **A.IT_DESC**, MAIN_USER = **A.MAIN_USER**
  (per row). Lite 078/00002 (C8) has IT_DESC `C8 FJ B` / `C8 FJ A` in AC_DATA and matches.
- Web: `finance/contraRefresh.ts:165-184` (rows from CONTRA_DATA with their IT_DESC; `mainUser: String(head.MAIN_USER ?? '')`
  at `:182`, i.e. the FIRST row's user on every leg).
- **Classification: (b) desktop older build** for IT_DESC (the 2020 build wrote '' on the fine legs). MAIN_USER: the
  2020 build saved row 1 with a null user; the web takes row 1's user for both legs (`:182`), where the desktop takes each
  row's own. Lite always writes one user on every row of a voucher (078/00002-00006 match), so this only shows on this old
  row. No money, no account. (Minor web note for the Mac: per-row MAIN_USER would follow `Ac_Ledr.cs:846/848` exactly.)

### 4. Sales Order 020/00001: no AC_DATA on the desktop

| | desktop | web expected |
|---|---|---|
| AC_DATA | **none** | `[0000101]` 000203/00001 Cr 5000; `[0000102]` 00001/000203 Dr 5000 |
| ROJ_MEL_DATA | **none** | `[0000101]` 000203/00001 Cr 5000 |
| SL_ORD_DATA | ADV_AMT 5000, **CASH_AMT 5000**, NET 38700, VCH_TIME 2023-12-01 **01:24:28** | (input) |
| SL_ORD_DETL / SL_ORD_ADJ | 1 row each (ORD_AMT 5000) | (input) |

Why: **not** advance 0 (CASH_AMT is 5000; 020/00004, the one order with advance 0, correctly has no AC_DATA and matches)
and **not** the 2020 build. It is a **half-save on NextDm before the missing tables were created**:
- the save writes SL_ORD_DATA / SL_ORD_DETL / SL_ORD_ADJ first (SL_ORD_ADJ ends at `TR_SALE_ORD.cs:9517`), then `:9520` runs `DELETE FROM UPI_DATA ...`
  (plain `ExeQuteDc`, no transaction around it). Only after that come `DELETE FROM AC_DATA` + `Ac_Ledr.Order_Ledr` (`:9558-9560`),
  `Order_Rojmel` (`:9563`) and `Order_Stk` (`:9566`).
- Next23 had no `UPI_DATA` table until 2 Dec 02:55 (LAB.md:150; C1.md:5 BLOCKED 2 Dec 00:50: every save fails with
  `Invalid object name 'UPI_DATA'`). The voucher time 01:24 is on 2 Dec, after the 00:05 switch to NextDm and before 02:55.
- C1 itself listed it as "Sales Order 020/00001 (half-saved)" (C1.md:198). 020/00002 (same content, 17:12, after the tables
  existed) has both legs and the day-book row, and matches.
- Desktop rule that would have written them: `Ac_Ledr.cs:30` leg `'01'` party Cr CASH_AMT (BOOK_DETL slot 1,
  `A.CASH_AMT <> 0`), and the slot-1 Dr leg after it; `Ac_Rojmel.cs:11` row `'01'` party Cr ADV_AMT.
- Web: `sales/salesOrderMoneyPosting.ts:121` (`pair(CASH_AMT, slot account, 'CASH', 1, ...)`), day book same file `:154-197`.
- **Classification: none of (a)-(d): LAB-SETUP (proven)**: half-saved by the missing UPI_DATA table. The web expectation is
  the source's posting. Money differs on the desktop (flag 1). Do not use this voucher as a parity sample. An Apply would
  write the 5000 pair (correct by source); Apply was not run.

### 5. Party Opening: 6 unverified (000201, 000202, 000203, 000204, 000206, 000207)

| party | OP_DATA as stored | desktop AC_DATA (book 000) | web expected |
|---|---|---|---|
| 000201 C3 RAMESH | OP_AMT 0 C, FINE_BAL 0, SL_FINE_BAL 0, DATA_TRFR Y | none | not built (refused) |
| 000202 C3 SURESH | same, all 0 | none | refused |
| 000203 C1 RAMESH | same, all 0 | none | refused |
| 000204 C1 PUNE | same, all 0 | none | refused |
| 000206 C2 MEHTA | same, all 0 | none | refused |
| 000207 C2 PUNE | same, all 0 | none | refused |

Reason given: `a carried opening (DATA_TRFR Y) with no legs: Balance TrFr ('BAL TRFR') or Party Opening ('TR_AC_OPBL') is
not recorded` (`finance/partyOpeningRefresh.ts:178-186`: `carried && !stored.length`).

Why it is unverified although nothing differs:
- **DATA_TRFR 'Y' does not mean "carried" on the desktop.** The Party master writes every OP_DATA row with
  `DATA_TRFR = "Y"` (`MS_ACCT.cs:7883`), and the column itself is `NOT NULL DEFAULT 'Y'` (`MS_UPDATE.cs:21087`, `:21102`). The 7
  openings that match (000205, 000208, 000211, 000214, 000218-000220, legs named TR_AC_OPBL) are DATA_TRFR Y too.
- **A zero opening posts no legs.** `Ac_Ledr.cs:13-23` (AcOp_Ledr): each of the 6 inserts has `OP_AMT <> 0`, `FINE_BAL <> 0`
  or `SL_FINE_BAL <> 0`. All three are 0 here, so the desktop's expected legs are none = stored none.
- These 6 rows come from the **2020 build** (parties of lanes C1, C2, C3 created on 1 Dec). The March source writes OP_DATA only
  when `nOpAmt + nOpGoldFine + nOpSilverFine != 0` (`MS_ACCT.cs:7862`). Lite-created parties with no opening (000209, 000210,
  000212, 000213, 000215-000217, 000221) have no OP_DATA row at all.
- **Classification: (d) check-gate only** (posting equal: no legs on either side), on an older-build OP_DATA shape. Needed in
  the web check: when OP_AMT, FINE_BAL and SL_FINE_BAL are all 0, expect no legs (match) rather than "not recorded".

### Summary table

| voucher | class | money/account differs? | evidence |
|---|---|---|---|
| 026/00001 | (b) older build (2020) | AC_DATA no (key-pairing artefact); ROJ sale row account swapped | C1.md:198; Lite 026/00010 = web |
| 026/00002 | (b) older build (2020) | same as 00001 | C1.md:198 |
| (026/00010) | (c) July 2025 day-book keys | no | LAB.md:50 |
| 001/00001 | (b) older build (2020) | ROJ cash row account swapped, amount equal | C3.md:258; Lite 001/00003+ match |
| 001/00002 | (b) older build (2020) | same, 2 rows | same |
| 010/00001 | (b) older build (2020) | no (artefact); CLR_DATE null | C3.md:258; Lite 010/00002 match |
| 078/00001 | (b) older build (2020) | no (IT_DESC, MAIN_USER only) | C3.md:258; Lite 078/00002 match |
| 020/00001 | LAB-SETUP half-save (proven) | **yes: desktop lacks 5000 advance pair + day-book row** | TR_SALE_ORD.cs:9520 vs :9560; VCH_TIME 01:24 2 Dec; C1.md:198 |
| Party Opening x6 | (d) check gate | no (zero opening, no legs) | Ac_Ledr.cs:13-23; MS_ACCT.cs:7862/7883 |

No (a) web fault found on any of these vouchers.

### Findings for the lead
- **R9-01 [B] low, Data Refresh > Account (all families): "changed" pairs rows by LEDR_KEY**, so a voucher whose leg keys are
  numbered differently (older build, July build) is shown with false amount/account changes (026/00001 `CR_AMT 0->64500,
  AC_CODE 00040->00003`, 010/00001 `DR_AMT 20->900`). `accountRefreshCompare.ts:137-160`. Suggest: when the keyed rows differ
  only in key, report "keys differ, postings equal" (match by account/ledger/Dr/Cr/fine first).
- **R9-02 [B] low, Party Opening check:** a zero OP_DATA row with DATA_TRFR Y and no legs is "unverified"; the desktop posts
  none for a zero opening (`Ac_Ledr.cs:13-23`) and writes DATA_TRFR Y on every master opening (`MS_ACCT.cs:7883`).
  `partyOpeningRefresh.ts:178-186`. Expect no legs instead.
- **R9-03 [note] Fine Jv refresh MAIN_USER from row 1 only** (`contraRefresh.ts:182`) vs per row (`Ac_Ledr.cs:846/848`).
  Shows only on the 2020-build 078/00001. No money.
- 020/00001: lab data note, not a finding (half-saved by the missing UPI_DATA table).

### Wrap-up
Cluster 55497 stopped at the end (see final line). Lab build and repo untouched. New files only:
`realdata\scripts\r9\sidesfull.mjs`, `realdata\scripts\r9\match.cjs`, `realdata\out\n23-r8b\r9-sides.json`, `r9-full.json`.
Cluster 55497 stopped (`pg_ctl stop -m fast`; status: no server running).

## Lane R10

## R10: Data Refresh > Account check again on lab year Next23 as stored, with PR #604 (branch agent/mac-rights-rows 045ea6c10)

Lane R10, 27 Dec 2026. Lab data only (Next23 = invented lab data). Check only, no Apply anywhere.

### Setup
- Worktree `C:\Users\DELL\wt\win2-r10` at **045ea6c10** (detached). `pnpm install --frozen-lockfile --prefer-offline
  --filter @datacare/api...` (lockfile identical to 64010193), `pnpm --filter @datacare/api... build` (core, db, types, api): ok.
- Diff 64010193..045ea6c10: **no migration, no `packages/db`, no `apps/api/integration` change** (loader unchanged). API files
  touched for the check: `finance/contra.ts`, `contraLedger.ts`, `partyOpeningRefresh.ts`, `purchase/purchasePosting.ts`,
  `purchaseRefresh.ts`, `purchaseReturnRefresh.ts`, `sales/orderCancel.ts`, `orderCancelRefresh.ts`, `saleReturnRefresh.ts`.
- Cluster 55497 started; `prisma migrate status` (worktree schema): **up to date** (83 migrations, nothing pending, nothing applied).
- Tenant `replay-next23` still present from R8's second load (AC_DATA 439 rows, as in R9), so **reused, not reloaded**.

### Run
- `API_ROOT=C:\Users\DELL\wt\win2-r10\web\apps\api YEAR=2023-2024 ORACLE_TENANT=replay-next23 OUT=realdata\out\n23-r10
  node realdata\scripts\acct-check.mjs <12 families>` (= `accountCheck`, check only). Counts `realdata\n23-r10-acct.out`,
  per voucher `realdata\out\n23-r10\<family>-detail.json`.
- Side by side: `realdata\scripts\r9\sidesfull.mjs` with the worktree API (derive + materialize inside a transaction that is
  always rolled back) -> `out\n23-r10\r10-full.json`; `r9\match.cjs` (pairs rows by account/ledger/Dr/Cr/fine, not by key)
  -> `out\n23-r10\r10-match.txt`.

### Result, R8 -> R10 (match / differs / missing / unverified of total)

| Family | vouchers | R8 (64010193) | R10 (045ea6c10) | change |
|---|--:|---|---|---|
| **Purchase Rtn** (048) | 7 | 5 / 1 / 0 / 1 | **6 / 1 / 0 / 0** | 048/00007 unverified -> match (B292) |
| **Sales Return** (046 + 346) | 16 | 8 / 0 / 0 / 8 | **10 / 6 / 0 / 0** | 046/00007, 346/00008 -> match (B290, B291); 046/00001-00006 unverified -> differs (AC_NAME only) |
| **Order Cancel** (081) | 6 | 0 / 0 / 0 / 6 | **6 / 0 / 0 / 0** | all 6 -> match (B289) |
| **Party Opening** | 13 | 7 / 0 / 0 / 6 | **13 / 0 / 0 / 0** | 6 zero openings -> match (B295) |
| **Purchase** (035, 041, 043) | 19 | 0 / 10 / 0 / 9 | 0 / 10 / 0 / 9 | none (no taxed bill on a non-T book in Next23) |
| Contra (017) | 7 | 0 / 7 / 0 / 0 | **6 / 1 / 0 / 0** | HD_VCH_NO / MAIN_USER equal on 00002-00007 (B293) |
| Sales (026, 032) | 30 | 0 / 28 / 1 / 1 | 0 / 28 / 1 / 1 | none |
| Sales Order (020) | 10 | 9 / 0 / 1 / 0 | 9 / 0 / 1 / 0 | none |
| Wh Sales (034) | 7 | 7 / 0 / 0 / 0 | 7 / 0 / 0 / 0 | none |
| Cash/Bank (001, 002, 005, 010) | 22 | 19 / 3 / 0 / 0 | 19 / 3 / 0 / 0 | none |
| Fine Jv (078) | 6 | 5 / 1 / 0 / 0 | 5 / 1 / 0 / 0 | none |
| Wh Sales Return | 0 | - | - | no `WH RTN` book |

Per-voucher comparison R8 vs R10 detail: Purchase, Sales, Sales Order, Cash/Bank, Fine Jv have the identical listed vouchers and
identical differences.

### Every voucher that is not match, with its reason

#### Purchase Rtn 048/00001 (differs): older-build data (2020 build), as R8
| | AC_DATA | ROJ_MEL_DATA |
|---|---|---|
| desktop as stored | `[01]` 000206/00008 Dr 55200; `[03]` 00008/000206 Cr 55200 | `[01_1]` 00008/000206 Cr 55200 |
| web expected (R10) | `[01]` 000206/00008 Dr 55200; `[11]` 00008/000206 Cr 55200 | `[01_1]` 00008/000206 Cr 55200; `[05]` 000206/00008 Dr 55200 |

Matched by account: AC_DATA equal apart from key 03/11; ROJ only-web row `[05]` party Dr 55200. Saved by lane C2 before the
2 Dec switch to NextDm (C2.md:55). Source: `Ac_Ledr.cs:520-529` (leg `'11'` NET_AMT; `'03'` only in the UAE branch `:487-517`),
`Ac_Rojmel.cs:781` (row `'05'` when BILL_OS <> 0); web `purchase/purchaseReturnPosting.ts`. Lite 048/00002-00007 match. Not a
web fault; do not use as a parity sample.

048/00007 (GST 1695.75 on book 048, BOOK_TYPE F, no TAX_DATA): now **match** on AC_DATA, ROJ_MEL_DATA and TAX_DATA (none).
The new gate `purchaseReturnRefresh.ts:75-80` refuses only a non-T book that HAS a GST register; Next23 048 has 0 TAX_DATA rows.

#### Sales Return 046/00001-00006 (differs): day-book AC_NAME only, build difference (July 2025 vs March), R8-03
All AC_DATA and TAX_DATA equal; amounts/accounts of every ROJ row equal. Only the return-line day-book row's AC_NAME:

| vch | ROJ row (desktop key = web key) | account | desktop AC_NAME | web AC_NAME |
|---|---|---|---|---|
| 046/00001 | `02_1` | 00003/000203 Dr 16500 | '' | C1 RAMESH |
| 046/00002 | `02_1` | 00003/000203 Dr 12900 | '' | C1 RAMESH |
| 046/00003 | `02_1`, `02_2` | 00003/000203 Dr 12900 each | '' | C1 RAMESH |
| 046/00004 | `02_1` | 00003/000209 Dr 64500 | '' | C8 KUMAR |
| 046/00005 | `02_1`, `02_2` | 00003/000212 Dr 64500 / 37672 | '' | Q1 RAMESH |
| 046/00006 | `02_1` | 00003/000215 Dr 24032 | '' | W1 KAPADIA |

6 vouchers, **8 rows** (R8 said 9; the count is 1+1+2+1+2+1 = 8). Desktop source (March) `Ac_Rojmel.cs:590` writes `F.AC_NAME`
(F = SL_DATA) on that row; the lab's July 2025 NextDm wrote ''. Web `sales/saleReturnPosting.ts` (metal row `AC_NAME: h.AC_NAME`)
follows March. No money. Exactly as the Mac expected. (Note: an Apply on these would write the party name into the day-book
row, i.e. the March behaviour.)

046/00007 (issued line only) and 346/00008 (only line SR_NO 2, IGST 2269.89): now **match** on all three tables.

#### Order Cancel: none (6/6 match)
081/00001-00006 (SR_NO 0, book 081 without BOOK_DETL slots, cash 00001 / kasar 00042, incl. negative refund and negative
kasar) all match: the same rows as R8's probe 2.

#### Party Opening: none (13/13 match)
000201, 000202, 000203, 000204, 000206, 000207 (OP_AMT, FINE_BAL, SL_FINE_BAL all 0, DATA_TRFR Y, no legs) now match
(`partyOpeningRefresh.ts:180-182`, unverified only when `acOpLedrLegs` would post something).

#### Purchase: 10 differs + 9 unverified, unchanged from R8
- **Differs (10): 035/00001, 041/00005-00013**: ROJ_MEL_DATA row keys only. Matched by account every AC_DATA, ROJ_MEL_DATA and
  TAX_DATA row is equal (`r10-match.txt`: no DIFF line). Keys: desktop 08 -> web 13 (x10), 03 -> 06 (x9), and on 041/00005 also
  12 -> 17. This is the July 2025 day-book key numbering (LAB.md:50, no finding). **Purchase has Apply on: an Apply on these 10
  would renumber their day-book rows to the March keys** (no amount, no account).
- **Unverified (9)**, refused before deriving, so no web rows: 041/00001 `older shape: unsupported ledger numbering`; 041/00002,
  041/00003, 041/00004, 043/00001-00005 `linked-to-sale or partial/stray SL_BILL reference outside CON PUR`. Same as R8 (not
  re-analysed; R8 gave the causes).
- **B292 on Purchase is not exercised by Next23**: the only non-T purchase book is 035 (BOOK_TYPE F) with 1 bill and TAX_AMT 0;
  041 (13 bills) and 043 (5) are BOOK_TYPE T. The new refusal `configuration drift: Purc_GST requires BOOK_TYPE T, the voucher
  has a GST register` (`purchaseRefresh.ts:156-162`) was not hit. A taxed bill on a non-T purchase book would have to be saved on
  the desktop to test it (lead schedules; P6 holds the desktop).

#### Contra 017/00001 (differs): older-build data (2020 build); B293 holds on the other 6
- **HD_VCH_NO: equal on all 7 contras and every leg** (R8: 14 legs differed `0000n` vs `00000`). MAIN_USER equal on 00002-00007.

| leg | desktop AC_DATA as stored | web expected (R10) |
|---|---|---|
| `[101]` 00001/00075 Cr 5000 | IT_DESC '' ; MAIN_USER null | IT_DESC 'C3 CONTRA ONE B' ; MAIN_USER '' |
| `[202]` 00075/00001 Dr 5000 | IT_DESC '' ; MAIN_USER 'ABC' | IT_DESC 'C3 CONTRA ONES A' ; MAIN_USER '' |

  CONTRA_DATA as stored: SR 1 MAIN_USER **null**, IT_DESC `C3 CONTRA ONE B`; SR 2 MAIN_USER `ABC`, IT_DESC `C3 CONTRA ONES A`;
  VCH_TIME 2023-12-09 21:38 = lane C3's 1 Dec session on the 2020 Pro build (C3.md:257 "CONTRA_DATA 017 voucher 00001").
  IT_DESC '': the 2020 build wrote no description on the legs (desktop source `Ac_Ledr.cs:842-844` copies `A.IT_DESC`; Lite
  017/00002-00007 match). MAIN_USER: the desktop copies **each row's** `A.MAIN_USER` (`Ac_Ledr.cs:842-844`); the web takes the
  first row's user for every leg (`finance/contraRefresh.ts:123`, `mainUser: String(head.MAIN_USER ?? '')`, and
  `contraLedger.ts:43-44` adds MAIN_USER only when non-empty). It shows only because the 2020 build left row 1's user null; Lite
  writes one user on every row. Same pattern as Fine Jv 078/00001 (R9-03), now also on Contra. No money.

#### Fine Jv 078/00001 (differs): unchanged, older build (R9 §3)
IT_DESC '' vs `C3 FJ ONE B` / `C3 FJ ONES A`; MAIN_USER null/'ABC' vs ''/''. `contraRefresh.ts:182` row-1 user (R9-03).

#### Reference families unchanged (R8/R9 causes stand)
- Sales 28 differs / 1 missing / 1 unverified: key numbering (2020 and July builds) and key-pairing artefacts (R9 §1, R9-01).
- Sales Order 020/00001 missing: LAB-SETUP half-save (R9 §4; desktop has no AC_DATA/ROJ, web expects the 5000 pair).
- Cash/Bank 001/00001, 001/00002, 010/00001: 2020 build (R9 §2).
- Wh Sales 7/7 match.

### Does the Mac's expectation hold?
**Yes.** Purchase Rtn, Sales Return and Order Cancel have no unverified voucher left and every voucher matches except
048/00001 (2020 build) and the day-book AC_NAME build difference on 046/00001-00006 (8 rows, no money). The six empty Party
Openings match (13/13). Contra: HD_VCH_NO / MAIN_USER (B293) now equal on every Lite contra; the one remaining difference is the
2020-build 017/00001 (IT_DESC, and MAIN_USER from row 1, the R9-03 pattern).

Notes for Apply on the three return kinds (not a decision): Apply on 046/00001-00006 would write the party name into the
return-line day-book row (March behaviour); Apply on 048/00001 would rekey `[03]`->`[11]` and add the party day-book row `[05]`.

### Coverage / rules
- Check only, 12 families. No Apply. No SQL Server access at all (everything from the as-stored tenant). Nothing written to
  55470, tenant default, `C:\DataCareNextS\SqlData\` or the repo. No desktop GUI. Probes: none needed.

### Wrap-up
Cluster 55497 stopped (`pg_ctl stop -m fast`; status: no server running). Worktree removed from git (`git worktree remove
--force` + `prune`; `git worktree list` no longer shows it; repo `git status` 0 lines). Four native files are left in
`C:\Users\DELL\wt\win2-r10\web\node_modules\.pnpm\` (sharp `libvips-42.dll`, `libvips-cpp-8.18.7.dll`,
`sharp-win32-x64-0.35.5.node`, argon2 `.node`): pnpm hard links to store files that the running lab web/API (4000/4001)
has loaded, so Windows refuses the delete. Not stopped (not my process); the folder can be deleted once those restart.
