# Win(2) final practical run P1-P8 on main 000aaaccf (F1, F2, F3, F8), the extractor on the real copies (X2) and the B340 / B341 counts (27 Dec 2026)

Follow-up of [WIN2-PRACTICAL-5](WIN2-PRACTICAL-5.md) (P7, R12). This is the **final proof** of `PRACTICAL-TEST.md` section 5 step 4: the eight shop
days once more, without a stop, on one build. Days F-P1 to F-P7 were walked on the live Lite desktop and the lab web through the screens; F-P8 "New
year" on the web only, on an isolated copy of the lab database. Lab data only (Next23 is invented lab data, so voucher numbers and lab party names are
shown). X2 ran on the two restored real years R24 and R25 and is published **redacted, totals only** (no company code or name, no rows, no amounts).
Asked and numbered on issue #480. Earlier: [P1-P3 and B1-B3](WIN2-PRACTICAL-1.md), [P4-P5 and B4](WIN2-PRACTICAL-2.md),
[P6 and R8-R10](WIN2-PRACTICAL-3.md), [MK1, R11 and A2](WIN2-PRACTICAL-4.md), [P7 and R12](WIN2-PRACTICAL-5.md).

| Lane | What | Build tested |
|---|---|---|
| F1 | B322 (reopened Sales bill with HuId, Counter, West% and Mrp saved unchanged); F-P1 "Setting up" and F-P2 "Buying" | desktop NextDm Lite (lab build July 2025), company 01, 2023-24 (Next23), 23/12/2023; web `main` **000aaaccf**, company 01, 2026-27, 23/12/2026 |
| F2 | F-P3 "A busy counter" and F-P4 "Orders and approval" | desktop as F1, 24/12 and 26/12/2023; web `main` **000aaaccf**, 24/12 and 26/12/2026 |
| F3 | F-P5 "Wholesale", F-P6 "Things go wrong", F-P7 "Closing" (with the web Data Refresh check, no Apply) | desktop as F1, 27/12, 28/12, 29/12/2023; web `main` **000aaaccf**, 27/12, 28/12, 29/12/2026 |
| F8 | F-P8 "New year": Year Create 2027-28, Balance TrFr (all eight buttons), carried balances against the old closing, the first day of 2027-28, an old-year voucher edited after the carry | web only, `main` **000aaaccf**, on an isolated PostgreSQL copy of the lab database (one read-only snapshot, 179 tables equal); never on the lab desktop or the lab tenant |
| X2 | first real run of the cutover extractor (#618) and its check, on the restored real years R24 and R25 | extractor branch `agent/mac-cutover-extract` @ f5a8464a4, check branch `agent/mac-cutover-transform` @ afcae80f7; read-only on the server |
| B340 / B341 counts | read-only counts on the lab web database asked by the Mac | web lab, `main` **000aaaccf** |

The results sheet (section 4 of `PRACTICAL-TEST.md`) gets a `FINAL 000aaaccf` result on every menu the final run walked; earlier results stay.
Nothing was written to SQL Server (read-only SELECTs); no desktop Data Refresh, Backup, Year Create or Balance TrFr; no desktop setting, book, COL_MAST
or PRINT_MAST changed. Year Create and Balance TrFr ran only on the isolated copy, which was deleted afterwards.

## Summary

**The final run P1-P8 is complete on both apps** (P8 web only, by the rule). Every voucher of the seven shop days posted the same AC_DATA, ROJ_MEL_DATA,
TAX_DATA, CASH_DATA and stock gross / net on both apps, except the two money items below, both fixed on `main` since. The Mac closed the final run on
#480 ("P1 to P8 are complete; that closes the final run").

| Day | Result on 000aaaccf | Rows |
|---|---|---|
| B322 | **PASS on both**: the reopened bill saved unchanged moved 0 columns on the desktop and 0 business columns on the web (only `row_id`) | — |
| F-P1 Setting up | PASS on both except Tag Opening and one Stock Report key; B273, U305, U306 (new row), U307 closed | **B340 URGENT** (a stone typed by its Weight was dropped on save, the tag 900 cheaper): fixed in #625; U337, U338 |
| F-P2 Buying | PASS on both: every account moves the same, sides Dr 7,52,637.74 / Cr 7,52,638.00 on both; P2-04, P2-05, B280, B281 closed | U337, U339, U340 |
| F-P3 A busy counter | PASS on both for every bill but one; U334, U335, P3-01 (direct pick), P3-02, P3-03 (Sales), P3-06, P3-07 closed | **B341 URGENT** (a rate with paise rounded before it is multiplied: silver Estimate 1,240 on the web, 1,232 on the desktop): fixed in #628; B343 (fixed in #628); G220 (not a gap, #628) |
| F-P4 Orders and approval | PASS on both after the correction of one bill; P4-01 (direct pick), P4-03 closed | **B342 URGENT** (Sales from an approval imported without rate on a day without a Daily Rate): fixed in #628; P4-02 stays as the web has it (Mac) |
| F-P5 Wholesale | PASS on both: every money, fine and stock row equal; U325, U326, U327, U329, U330 closed | B345 (Mac, in work); U341, U343, U344 (Win(3), C15) |
| F-P6 Things go wrong | PASS on both: rate, party and weight corrected after saving, delete and re-entry, delete refusals; P6-01 / B296, P6-05 / U333, U332 closed; U331 partly closed | B346 = SRT-097, no change |
| F-P7 Closing | PASS on both: cash -4,000 and bank +1,000 on both; Cash Bank, Tag Stock, Stock, Sales, Purchase, Gst and Ledger reports equal; web Data Refresh check: every F3 voucher matches | U342 (Win(3), C15) |
| F-P8 New year (web, copy) | Year Create and Balance TrFr PASS: 41 of 41 balance-sheet accounts open 2027-28 at their exact closing in money, gold and silver; income and expense accounts at 0; tags 33, open orders 6, approvals 8, bills 20 carried; numbers restart | B324, B325, B326, B327 (Win(3), C14) |

Three days of F3 together: sides **Dr 77,058.10 / Cr 77,058.37 on both**. The only balance gap left in the run is B341's +8 on F1 CUSTOMER ONE, carried
from F-P3.

**Rulings (Mac, #480):**
- **B340** (F1-01, Tag Opening stone typed by its Weight emptied and the stone row dropped on save): confirmed; it hits every company whose KrAWt column
  is hidden (the installer's setting). **Fixed in #625** as NextDm `TR_TAG_OPBL.cs:4673-4677`: a typed Weight stays and fills an empty KrWt.
- **U337-U340** (F1-02 to F1-05): **Win(3)**, one PR after C13 (stone P/W also in the Purchase tag grid and a reopened Tag Opening; G / I / P typed in a
  Stock Report code box is text; label stone amount `SN / 1,500`; Cash and Bank Payment Enter on Employee goes to Save).
- **B341** (F2-01) and **B344** (the same on Purchase, found by the Mac): the desktop multiplies the rate as the cell shows it; **fixed in #628** on
  Sales, Sales Return, Wh Sales Return and Purchase.
- **B342** (F2-02): the import takes today's rates and, when today has none, those of the bill's date; **fixed in #628**.
- **B343** (F2-03, URD line RTyp): a new purchase line is stored with RTyp `F` (`TR_PURC.cs:6324`); **fixed in #628**.
- **G220** (F2-04, Sales Report Cust Name box): **not a gap**: Cust Name filters only the order reports, and Order Report has it; written down in
  `desktop-adaptations.md` in #628.
- **B345** (F3-01, Wh Sales tag line TAG_GWT / TAG_NWT saved 0): real; the Mac fixes it.
- **B346** (F3-04, Credit Note whole-bill import of a loose line, fine desk 0 / web 1.200): **it is SRT-097**: the desktop's 0 is the fault of 41a and
  is not copied. **No change.**
- **U341-U344** (F3-02, F3-03, F3-05, F3-06): **Win(3), package C15** (Wh Sales print, Ledger drill Exit back to the party's detail, Wh Sales stone grid
  stops, row 1 of the issue grid below the header).
- **P4-02** (approval + leg TR_TYPE, now visible in the Stock Report In column): stays as the web has it (its row adds up, closing equal).
- **B324** (F8-04, Ac Balence drops a ledger leg under a code with no account): money; Ac Balence names such codes with their balances and stops before
  writing. **B325** (F8-01, Year Create dates overlapping another year): refused with the year named (WEB-CHANGE: one database for all years).
  **B326** (F8-02, an old-year voucher edited after the carry): the desktop way stays, but the save says Balance TrFr must run again and Data Refresh
  shows the carry as out of date. **B327** (F8-03, a carried tag's opening weights): the tag's own weights, as the desktop. All four: **Win(3), C14**.
  The 12,960 under `CARD A/C` is lab data of the B228 time, no repair.
- **X2:** `--leave-out-other-editions` is right for both trials (those screens are not in Lite); rounding is accepted for the trials only
  (`--accept-rounding`; a real move asks the shop); every `noWebHome` column is named with its reason in #619 (b1e2d7f8c), any other value still stops;
  `timeLost` was a real gap of the web, **fixed in #624** (stock rows keep the voucher's time).

**Counts the Mac asked for (web lab, read-only, totals):**
- **B340:** web Tag Opening and Only Tag Entry hold 55 tags. Tags whose stone row is missing although the tag carries a stone weight or amount: **3**,
  all on Tag Opening from earlier lanes (20-22 Dec, older builds; TOP/00005 ORG100008, TOP/00006 ORG100009, TOP/00007 ORG100010), how their stones were
  typed is not recorded, so they are *possible* B340 cases. The one known to be typed by Weight, TOP/00018 ORG100070 (F1), lost its stone and was
  corrected by an edit (now SN 0.3 / 900). Six other tags carry their stone rows.
- **B341:** saved lines SL_DETL 63 (61 gold, 2 silver), SL_DETL_RTN 20; lines with paise in ITM_RATE **0 of 63 and 0 of 20** (the web stored the
  already-rounded rate). Lines that carry the old amount: the silver lines priced from a paise Daily Rate, **2**: Estimate 032/00004 (the B341 bill)
  and 032/00002 (its day's silver rate was 60.00, so likely right). All gold lines use whole-rupee rates per 10 g.

**Known open after the final run:** B324-B327 (Win(3), C14); U337-U340 (Win(3), after C13); U341-U344 (Win(3), C15); B345 (Mac, in work); U331 rest
(Credit Note print: Total-row Taxable, amount in words, HSN table); P3-11 (row removal recalculates at once on the web); P5-05 (Fine Jv / Contra label
during entry, recorded); P4-04 and the other lab COL_MAST differences (lab data); P1-05 (User Create for administrators only, decided); the delete of a
sale whose credit note stays (recorded WEB-CHANGE). Closed in this run: B322, B340-B344, G220, B346, P4-02 (decided), and the closed rows listed per day.

**Lab setup.** Desktop lab build July 2025 (no KrLsWt column on Tag Opening; Gstr 1 print from the 2019 rpt file, B298 note only); desktop Sales,
Estimate, Purchase Rtn, Cash Payment, receipt and Order Cancel View `0x800A5023`, Sales Order View `0x800A5036`, and the `Cannot open database
"NextImage"` box on every tag pick and reopen (LAB-SETUP, known); label, Wh Sales, Credit Note and report previews work. Web F-P6 / F-P7 dates
(28-29/12/2026) are after today's real date, so the web Gst and Stock pages warn "Entry Date > Curent Date" (lab calendar). Web pages open in about
1.0-1.6 s after a settle; a reopened bill loads in 1.53 s and its unchanged re-save takes 1.58 s (first save 0.19 s); order help to Order Amt 1.68 s.

Redactions in this document: the lab login's password file and the copy cluster's password file are not named; the X2 local data folders are not
named; F8's read-only R24 desktop selection is given in counts only. The lab company's GST number is masked in the desktop Gstr 1 and Credit Note
pictures ([`F2-p3-gstr1-desk.png`](../evidence/final/F2-p3-gstr1-desk.png), [`F2-p4-gstr1-desk.png`](../evidence/final/F2-p4-gstr1-desk.png), [`F3-p6-gstr1-desk.png`](../evidence/final/F3-p6-gstr1-desk.png), [`F3-p6-b-view-desk.png`](../evidence/final/F3-p6-b-view-desk.png)). Desktop pictures show the DataCare window
only, cropped above the taskbar.


## Lane F1

## F1: final practical run, days F-P1 and F-P2 (Win(2), lane F1, 27 Dec 2026)

Desktop: NextDm Lite (`HDD_MAST.REF_NO = 'L'`), company 01, 2023-24 (Next23), dates **23/12/2023**. Web: http://127.0.0.1:4001 built from
main **000aaaccf** (`git -C C:/Users/DELL/wt/lab-build log --oneline -1` = `000aaaccf C10: the grid extras go; ...`), company 01, 2026-27, dates
**23/12/2026**. Walk per `orchestration/PRACTICAL-TEST.md` section 2. Pictures `evidence\final\F1-*-desk.png` / `-web.png` (desktop shots with DataCare
in front, cropped at y<728, helper `lanes\F1\d.py`; web Playwright 1366x768, one browser, closed after each run). SQL read-only (`lanes\F1\sqd.sh`,
`sqj.py`, `snap.py` = every column of a voucher's rows, `cmpsnap.py` = before/after, `xcmp.py` = desktop vs web by column name).

### URGENT (money, stock or tax wrong)

1. **F1-01 (Tag Opening stone, money on the tag, data lost on save):** a stone typed the desktop way (ItCode SN, **Weight** 0.300, Rate 3,000)
   is emptied on the web when the cursor leaves Weight (KrWt 0 - KrLsWt 0 = 0); ItAmt stays blank and the save **drops the whole stone row**:
   web TOP/00018 tag ORG100070 saved `BAR_IDTL` none, `BAR_DETL.OTH_AMT 0`; desktop 000/00011 tag ORG00036 `BAR_IDTL` SN KR_WT 0.3 / IT_GWT 0.3 /
   IT_AMT 900, `OTH_AMT 900`. No message. The tag sells 900 cheaper. Build note: the lab desktop (NextDm July 2025) has no KrLsWt column and copies a
   typed Weight into KrWt (`csharp_nextdm TR_TAG_OPBL.cs:4673-4677`); the March 2026 source the web follows recomputes Weight = KrWt - KrLsWt when
   KrLsWt is shown (core `tagStone.ts`, `:4787-4792`). Typing KrWt works on the web. Purchase's tag stone grid (no KrLsWt) keeps a typed Weight on
   the web. Details below.

Nothing else of days F-P1 and F-P2 moved differently: party, purchase, return, cash, bank, sales, GST and stock figures are equal (sections below).

### B322 (reopened Sales bill saved unchanged) - PASS on both apps

Bill made fresh on both (no saved bill with HuId + West% existed on either app):
- Daily Rate 23/12 gold 63,000 / silver 76,000 on both (`Data Are Saved.` on both; grids equal: 916/GO 57,960, FGL 63,000, C5x 676 / tax 696 / Pr 684,
  FSL 760, SL 608; the web has one more group V3G = data). P1-04 (red date error) is gone on the web.
- Tag Opening, item P1GLD, Counter 001 (help, one row MAIN STOCK), HuId F1HU01, HuWt 10.5, GrWt 10.5, LbrRate 500 / LbrAmt 5,250 (item), Mrp 72,000.
  Desktop 000/00010 tag **ORG00034**; web TOP/00017 tag **ORG100068**. Lite hides West% in the tag grid (COL_MAST TAG_DETL West% N on both) and in the
  Sales grid (Sales COL_MAST hides BagWt, Counter, Fine, Ght%, GhtAmt, GhtWt, Lbr%, LDisc%, LDiscAmt, LotNo, Mrp, PrCost, Touch, West% on both; the web
  also hides EmpCod, RtWith, Style). So West% stays 0 on both, Counter is kept from the tag, the hidden Mrp becomes the labour (LbrAmt 72,000, ItRate /
  ItAmt / ITM_MRP 0) on both.
- Sales, Gold Tax Invoice, walk-in `F1 WALKIN CUSTOMER` (address question answered No on both), tag picked, no rate typed: Net 72,000, GST 3% 2,160,
  Total 74,160, cash 74,160 on both. Desktop **026/00029**, web **SL/00038**.
- Saved row, desktop = web (86 SL_DETL columns equal; differences only codes/keys: AC_CODE 00045/WALKIN, TAG_NO, VCH_TYPE TGSL/SL, VCH_SRNO,
  ISU/ORD_LC_CODE 00/01, TAX_RVRS 'N'/null): TBL_CODE 001, HM_ID F1HU01, HM_ID_WT 10.5, GWT = NWT = FINE = KR_NET_WT = KR_FINE 10.5, ITM_WEST_PRC 0,
  ITM_GHT_WT 0, ITM_TOUCH 0, ITM_RATE 0, ITM_AMT 0, LBR_TYPE G, LBR_RATE 0, LBR_AMT 72,000, ITM_MRP 0, TOT/NET 72,000, DISC/IT_DISC 0, TAG_GWT/NWT 10.5.
  MAIN_STOCK equal (37 columns, the same codes differ, web SR_NO 3 / desk 1).
- **Reopen and save unchanged.** Desktop: `<` from the next voucher, NextImage box (LAB-SETUP) Continue, Save, Print Menu, Exit. Web: Voucher No, F1,
  type 00038, Enter (`Loaded #00038`), Save (`Saved — Voucher #38`, PUT /api/sales/00038 200).
  - Desktop before/after (`lanes\F1\b322-d-before.json` / `-after.json`): SL_DATA 110 columns, SL_DETL 107, MAIN_STOCK 51, AC_DATA 5 rows x 29, TAX_DATA
    2 x 27, ROJ_MEL_DATA 2 x 34: **0 columns changed** (even VCH_TIME stays).
  - Web before/after (`b322-w-before.json` / `-after.json`): SL_DATA 107 columns, SL_DETL 108, MAIN_STOCK 54, AC_DATA 5 x 31, TAX_DATA 2 x 29,
    ROJ_MEL_DATA 2 x 35: **0 business columns changed**; only the internal `row_id` of the rewritten rows moves (84->85, 85->86, 395->396, AC_DATA
    1051-1055 -> 1056-1060, TAX_DATA 221/222 -> 223/224). Counter 001, HuId F1HU01, HuWt 10.5, West% 0, Mrp 0 / LbrAmt 72,000, GhtWt 0 and LDiscAmt 0
    all kept.
- Pictures: [`F1-b322-top-row2-desk.png`](../evidence/final/F1-b322-top-row2-desk.png), [`F1-b322-top-row-web.png`](../evidence/final/F1-b322-top-row-web.png), [`F1-b322-sale-row-desk.png`](../evidence/final/F1-b322-sale-row-desk.png), [`F1-b322-sale-tag-desk.png`](../evidence/final/F1-b322-sale-tag-desk.png), [`F1-b322-sale-reopen2-desk.png`](../evidence/final/F1-b322-sale-reopen2-desk.png),
  [`F1-b322-sale-resave-desk.png`](../evidence/final/F1-b322-sale-resave-desk.png), [`F1-b322-sale-reopen-web.png`](../evidence/final/F1-b322-sale-reopen-web.png), [`F1-b322-sale-resave-web.png`](../evidence/final/F1-b322-sale-resave-web.png).
- Side results: web reopen 1.53 s from Enter in the help to `Loaded`, web save of the unchanged bill **1.58 s** (customer waits; first save 0.19 s).
  Voucher No is read-only on both until a double click (desktop `TR_SALE.cs:4814`, web `SaleVoucherNo.tsx`), so typing a number + Enter does not
  load on either; F1 list or `<` used. An empty form saved on the web answers `Please Insert Item Value Nat Amount = 0 and try` (nothing written).

### Results sheet (section 4 lines, commit 000aaaccf, day F-P1)

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Company | Books | a changed serial name, default print and tax show on the next voucher | opened, list, focus Book Code; closed with Exit | PASS 000aaaccf (both open on Book Code, no change by rule) | again (no book change allowed in the lab) | F-P1 |
| Company | User Create | log in as that user | F1USER type User | PASS 000aaaccf (same Enter order Create New User > Old Password > New > Confirm > User Type > Save, `User Are Created.` on both; desktop USER_SET 185 rows all Y, web 488 all Y) | web as F1USER: Party, Sales, Daily Rate, Books open, User Create `You Have No Rights.....` (P1-05, decided); desktop login as the user not run (restart) | F-P1 |
| Master | Party | the new party is found on every voucher | 000222-000224 / 100239-100241 | PASS 000aaaccf (45-box Enter order identical from Ac Name to Khata No, then the Save button on both; Enter on Save saves on both; Save on a blank form `Enter Party Name and Account group Detail` on both) | web State blank (company state blank in web data, P1 note) | F-P1 |
| Master | Employee | picked on a bill; totals per employee | 007 F1 EMPLOYEE ONE on both | PASS 000aaaccf (Name > Account > User > Amount > Day Hour > Save, `Data Are Saved.`, USER_NAME ABC on both; account 00065 SALARY EXP / web BANKCHRG: web has no salary account = data) | blank name: web `Please Insert Employee Name ...`; desktop cannot leave a blank name after a save because the lab has a blank-named employee 005 (`This Employee Name already Exist in '005' ...`, MS_EMP.cs:1390-1410 = data) | F-P1 |
| Master | Item | rate, tax, labour type and stock type fill | F1GLD | PASS 000aaaccf (Pr Code help ORN > OR, Gr Code Enter > help, GOLD ORN > GO, code ORGO typed over F1GLD; B273 closed: typed text + Enter opens the help on both); edit after save PASS on both | Rate Per: desktop combo kept a typed `7113` as RATE_TYPE `7` (my keying slip, corrected), web select ignores it | F-P1 |
| Master | Tax | the rate on a bill | F1 `F1 GST 3%` 3% | PASS 000aaaccf (Code > Desc > Tax% > Add Tax% > Ac Code > grid Tax Type > Tax Name on both; TAX_MAST SR 0 equal, account 00085 / GST = data) | — | F-P1 |
| Master | Party Opening | balance on the voucher screens and first line of the ledger | 3 parties | PASS 000aaaccf (Party > VchNo cell > Amount > Cr/Dr > Gold > Cr/Dr > Silver > Cr/Dr > Save on both; AC_DATA 5 rows identical incl. LEDR_KEY suffixes A02/A04/A01/A03/A04; reopen shows 30,000 Dr / 4.000 Dr on both) | web keeps the green `Data Are Saved.` banner after the reopen (cosmetic) | F-P1 |
| Master | Item Opening | Stock Report opening and the item stock label | F1GLD 2 pcs 21 g, touch 92, rate 6,000 | PASS 000aaaccf (Pcs > GrWt > NetWt > Touch > West% > Fine > Rate > ItmAmt > LType > LRate > LbrAmt > OthAmt > NetAmt; Fine 19.320, ItmAmt / NetAmt 1,15,920 on both; MAIN_STOCK ITOBL equal) | — | F-P1 |
| Master | Tag Opening | the tag shows in Tag Stock and sells with its own figures | 000/00010-00011 / TOP/00017-00018 | DIFF F1-01 (stone Weight wiped on the web, stone row not saved), F1-02 (U306 on a reopened voucher); main row equal (Counter help, HuId > HuWt > HuId2 > Pcs, LbrAmt 4,538 / 3,520) | desktop label View works now: [`F1-p1-top-view-desk.png`](../evidence/final/F1-p1-top-view-desk.png) (ORG00035 G 8.250 N 8.250 LP 550; ORG00036 SN / 900); web edit through Load PASS; narration box 100 on both (U305 closed) | F-P1 |
| Other | Daily Rate | the new rate fills on Sales the same day | 23/12 63,000 / 76,000 | PASS 000aaaccf (U307 gone: no red date text; grid equal; `Data Are Saved.`) | — | F-P1 |
| Report | Ledger Report | every voucher of the day | list filtered `F1` | PASS 000aaaccf (F1 CUSTOMER ONE 30,000 Dr / 4.000 g Dr, F1 SUPPLIER ONE 15,000 Cr / 3.000 g Cr, F1 WHOLESALER ONE 10.000 g Dr on both) | — | F-P1 |
| Report | Stock Report | opening + in - out = closing | F1GLD 01/04-23/12 | PASS 000aaaccf (Op 2 / 21.000, Pr 2 / 14.650, Cl 4 / 35.650 on both); DIFF F1-03 (G, I, P typed in a code box run a summary on the web) | — | F-P1 |
| Report | Tag Stock | exactly the tags in the tray | F1GLD Stock Tag | PASS 000aaaccf (ORG00035 / ORG100069 8.250 HuId tag, ORG00036 / ORG100070 6.400 Oth 900; 2 pcs 14.650 on both) | desktop Tag Stock opens with From = today, Stock Report with From = 01/04 (both apps alike) | F-P1 |

Day F-P1 money: the only money of the day is the B322 bill (cash 74,160 Dr, sales 72,000 Cr, GST 2,160 Cr, TAX_DATA 2 x 1,080 / TOT 74,160) and it is equal on both.
Party openings have no contra on Lite (both). Cash Bank and Gst Report: no other movement on the day.

### Results sheet (section 4 lines, commit 000aaaccf, day F-P2)

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Transaction | Purchase | stock in, tags made, supplier balance, input tax | 041/00014 (web 041/00029), F1 SUPPLIER ONE, line 1 F1GLD 2 pcs 17.5 / Oth 0.5 / touch 92 / west 1 / rate 6,300 / LRate 450 with 2 HuId tags (F1HU03 10 g + stone SN 0.5 g @ 3,000, LsWt 0.5; F1HU04 7.5 g), line 2 loose lot WthStk Y 4 pcs 30 g / 92 / 6,300 / 400 | PASS 000aaaccf: Gross Enter opens the line stone grid on both (P2-04 closed), Fine before Rate on both (P2-05 closed); Net 2,93,358, GST 8,800.74, Total 3,02,159, line 1 Fine 15.810 / ItAmt 99,603 / LAmt 7,875, line 2 27.600 / 1,73,880 / 12,000 on both; PR_DATA 59, PR_DETL 97, BAR_DETL 90, BAR_IDTL 43, MAIN_STOCK 38-40 columns equal except codes; KR_NET_WT 9.5 on both (B281 closed); TAX_DATA TOT 3,02,159 on both rows (B280 closed); DIFF F1-02 (stone P/W blank on the web) | desktop Purchase View: no visible preview (LAB-SETUP suspected, as P2); web print not opened; desktop tag grid total counts the trailing blank row (3 pcs), web 2 (desktop look only, saved 2 tags on both) | F-P2 |
| Other | Only Tag Entry | loose stock down, tag stock up by the same weight | 015/00005 (web TGN/00010) | PASS 000aaaccf (Stock Item F1GLD shows 10 / 83.150 / 82.650 on both; tags 8.000 HuId F1HU05 + 6.500, labour 550 = 4,400 / 3,575; MAIN_STOCK loose -2 / 14.500 and two tags +, equal) | web BAR_DATA.OP_STK 'Y' (desktop blank) still, no report effect | F-P2 |
| Other | Tag Print | the label shows the figures of the tag | book 041 voucher 00014 / 00029 | PASS 000aaaccf (Book > Vch No loads the same 2 tags with Pcs, GrWt, NetWt, LbrRate, LbrAmt, OthAmt) | desktop label View works ([`F1-p2-tp-view-desk.png`](../evidence/final/F1-p2-tp-view-desk.png)), web `Print 2 label(s)` ([`F1-p2-tp-label-web.png`](../evidence/final/F1-p2-tp-label-web.png)): same lines G / N / LP 550 / SN; DIFF F1-04 (stone amount 1,500 vs 1500) | F-P2 |
| Transaction | Purchase Rtn | stock out, supplier balance, tax taken back | 048/00012 (web PRT/00013) ORG00038 / ORG100072 7.5 g, rate 6,300 | PASS 000aaaccf (same Enter order TagNo > ItCode > ItName > Counter > Design > Pcs > GrWt > OthWt > NetWt > Touch > West% > Fine > Rate > ItAmt > Ltype > LRate > LAmt > OthAmt > NetAmt; 47,250 + 4,125 = 51,375 on both) | web return book PRT is a tax book (GST 3% preset, saved 52,916 first); corrected by reopening and typing TAX FREE (edit PASS, `debited supplier ₹51,375`) = data (desktop 048 is a non-tax book); desktop View `0x800A5023` (LAB-SETUP, known); web saved-voucher button reads `Update #00013` | F-P2 |
| Transaction | Cash Payment | supplier, cash falls | 002/00006 (web PAY/00006) 1,25,392 | PASS 000aaaccf (AcCode > It Desc > Amount > Kasar on both; CASH_DATA, AC_DATA equal); DIFF F1-05 (Enter after Employee) | desktop receipt View `0x800A5023` (LAB-SETUP known) | F-P2 |
| Transaction | Bank Payment | bank falls; cheque number and date | 010/00008 (web BKP/00012) cheque 007001, 1,25,392 | PASS 000aaaccf (AcCode > It Desc > Bank Name > Chq Ac Name (payee filled) > Chq No > Clearing date (voucher date) > Amount > Charges > Kasar on both; CHQ_NO, BANK_NAME, CHQ_PRINT_NAME, CLR_DATE equal); DIFF F1-05 | — | F-P2 |
| Report | Ledger Report | every voucher of the day | F1 parties | PASS 000aaaccf (supplier back to 15,000 Cr / 3.000 g Cr after purchase 3,02,159 Cr, return 51,375 Dr, cash 1,25,392 Dr, cheque 1,25,392 Dr on both) | — | F-P2 |
| Report | Stock Report | opening + in - out = closing | F1GLD 01/04-23/12 | PASS 000aaaccf (Op 2 / 21.000, Pr 8 / 61.650, In 2 / 14.500, Ou 3 / 22.000, Cl 9 / 75.150 on both); F1-03 still | — | F-P2 |
| Report | Tag Stock | exactly the tags in the tray | F1GLD Stock Tag | PASS 000aaaccf (5 tags: 2 opening, 1 purchase (the returned one out), 2 from the lot; 5 pcs, 39.15 / 38.65 on both) | — | F-P2 |
| Report | Cash Bank | closing cash equals the money counted | cash 23/12 | PASS 000aaaccf (F1 rows: Cash Payment 1,25,392 Cr, Gold Tax Invoice 74,160 Dr, same order book by book; opening balances differ = other data) | — | F-P2 |
| Report | Gst Report | taxable value and tax per rate | Gstr 2, party F1 SUPPLIER ONE, 23/12 | PASS 000aaaccf (invoice -00014 / -00029: 2,93,358, CGST / SGST 1.50 % 4,400.37, Total 3,02,159 on both) | desktop Crystal preview ([`F1-p2-gstr2-desk.png`](../evidence/final/F1-p2-gstr2-desk.png)), web PDF (`F1-p2-gstr2-web.pdf`); web State Code blank (data); web Grid Gstr 2 asks `Please Select Section Type And Try...` (no Grid button on the Lite desktop) | F-P2 |

Books after F-P2 (the five F1 money vouchers 026/00029 = SL/00038, 041/00014 = 041/00029, 048/00012 = PRT/00013, 002/00006 = PAY/00006,
010/00008 = BKP/00012): every account moves the same (cash 74,160 Dr / 1,25,392 Cr; bank 1,25,392 Cr; sales 72,000 Cr; purchase 2,93,358 Dr /
51,375 Cr; GST out 2,160 Cr; GST in 8,800.74 Dr (desktop one account 00085, web GSTINPUT = chart); supplier 3,02,159 Dr / 3,02,159 Cr). Two sides:
Dr 7,52,637.74 / Cr 7,52,638.00 on **both** (the purchase's 0.26 GST rounding, same on both, as P2's 0.21). Stock F1GLD 9 pcs 75.650 / 75.150
and the same 5 tags in the tray on both.

### Findings

#### F1-01 [B] Tag Opening: a stone typed in Weight is emptied on the web and the stone row is not saved
- Severity: high (money on the tag: OthAmt lost, the tag is priced 900 lower; a typed row disappears with no message)
- Scenario (both apps): Tag Opening, date 23/12, It Type Gold, row 1 F1GLD tag (Counter 001, HuId F1HU02, HuWt 8.25, GrWt 8.25); row 2 F1GLD, Counter
  001, GrWt 6.4, Enter opens the stone grid, ItCode `SN` Enter, Enter past Pcs / KrWt / KrLs% (/ KrLsWt on the web), **Weight `0.3`** Enter, Con%,
  P/W, Rate `3000` Enter, finish the rows, narration `F1 OPENING TAGS DAY F-P1`, Save.
- Desktop (expected): Weight keeps 0.300 and KrWt becomes 0.300, ItAmt 900, tag OthAmt 900 ([`F1-p1-top-stone-desk.png`](../evidence/final/F1-p1-top-stone-desk.png)); saved 000/00011 tag
  ORG00036 `BAR_IDTL` IT_CODE SN, KR_WT 0.3, IT_GWT 0.3, IT_RATE_TYPE W, IT_RATE 3000, IT_AMT 900; `BAR_DETL.OTH_AMT 900`; label View shows
  `SN / 900` ([`F1-p1-top-view-desk.png`](../evidence/final/F1-p1-top-view-desk.png)). Source of the lab build: `csharp_nextdm TR_TAG_OPBL.cs:4673-4677` (Weight typed while KrWt is 0 -> KrWt =
  Weight); its grid has no KrLsWt column.
- Web (actual): Weight shows 0.3 while typing, Enter -> Weight empty again (`VALS Weight row 1=` after Enter), ItAmt blank, OthAmt blank
  ([`F1-p1-top-stone-web.png`](../evidence/final/F1-p1-top-stone-web.png)); saved TOP/00018 tag ORG100070 with **no BAR_IDTL row** and `OTH_AMT 0`. Cause: core `tagStone.ts` (Jun 2026
  `TR_TAG_OPBL.cs:4787-4792`): when the KrLsWt column is shown, Weight = KrWt - KrLsWt, so a typed Weight with KrWt 0 becomes 0; a stone row with
  weight and amount 0 is then left out of the save. Typing **KrWt** 0.3 instead gives Weight 0.300 / ItAmt 900 and saves (used to correct
  TOP/00018 through Load + Update: BAR_IDTL SN 0.3 / 900, OTH_AMT 900). Purchase's tag stone grid (KrWt, KrLs%, Weight, no KrLsWt) keeps a typed
  Weight on the web (ItAmt 1,500, dry run).
- Evidence: [`F1-p1-top-stone-desk.png`](../evidence/final/F1-p1-top-stone-desk.png), [`F1-p1-top-ready-desk.png`](../evidence/final/F1-p1-top-ready-desk.png), [`F1-p1-top-view-desk.png`](../evidence/final/F1-p1-top-view-desk.png), [`F1-p1-top-stone-web.png`](../evidence/final/F1-p1-top-stone-web.png), [`F1-p1-top-save-web.png`](../evidence/final/F1-p1-top-save-web.png),
  [`F1-p1-top-edit-web.png`](../evidence/final/F1-p1-top-edit-web.png); SQL `SELECT * FROM BAR_IDTL WHERE CO_BOOK='000' AND VCH_NO='00011'` (1 row) / web `"BAR_IDTL" ... "CO_BOOK"='TOP' AND
  "VCH_NO"='00018'` (0 rows before the correction).
- Edition check: Lite company 01; the stone grid and its Weight column are shown by COL_MAST TAG_IDTL on both (web hides KrAWt / KrA% / Disc% =
  lab COL_MAST difference, no effect here).
- Needed: a Weight typed with KrWt 0 is kept and copied to KrWt (desktop rule), or at least the typed stone row is never dropped silently; the Mac
  decides which build's rule applies when KrLsWt is shown (July 2025 build has no KrLsWt column).
- Proposed plan row: "Tag Opening / Only Tag Entry stone grid: a Weight typed while KrWt is 0 is emptied (Weight = KrWt - KrLsWt) and the stone row
  is not saved; desktop keeps it and copies it to KrWt (NextDm TR_TAG_OPBL.cs:4673-4677); lab F1: OTH_AMT 900 lost on ORG100070."
- How to verify: the scenario above on the web; after Weight Enter the row shows Weight 0.300, KrWt 0.300, ItAmt 900; saved BAR_IDTL row SN 0.3 /
  900 and BAR_DETL.OTH_AMT 900; label shows `SN / 900`.

#### F1-02 [U] Stone P/W stays empty on the web in the Purchase tag grid and on a reopened Tag Opening (U306 covers only a new Tag Opening row)
- Severity: low-medium (BAR_IDTL.IT_RATE_TYPE '' instead of W; a piece-rated stone would be priced by weight unless P is typed)
- Scenario: (a) Purchase 041, tag row 1, stone grid ItCode `SN` Enter ... (b) Tag Opening: Load TOP/00018, click GrWt of row 2, Enter, `SN`.
- Desktop: P/W fills `W` from the stone item ([`F1-p2-pur-st1-desk.png`](../evidence/final/F1-p2-pur-st1-desk.png), [`F1-p1-top-stone-desk.png`](../evidence/final/F1-p1-top-stone-desk.png)); saved BAR_IDTL.IT_RATE_TYPE `W` (041/00014
  ORG00037; 000/00011 ORG00036).
- Web: P/W blank after the pick (walk log `P/W row 1 = `); saved IT_RATE_TYPE '' on 041/00029 ORG100071 and TOP/00018 ORG100070
  ([`F1-p2-pur-tag1-web.png`](../evidence/final/F1-p2-pur-tag1-web.png), [`F1-p1-top-edit-web.png`](../evidence/final/F1-p1-top-edit-web.png)). A new Tag Opening row does fill W (U306 fix, seen in the probe: `P/W row 1 = W`).
- Proposed plan row: "Stone P/W from the stone item (TR_TAG_OPBL.cs:4353-4356) also in the Purchase tag stone grid and on a reopened Tag Opening;
  lab F1: BAR_IDTL.IT_RATE_TYPE '' on 041/00029 and TOP/00018, desktop W."
- How to verify: both scenarios show P/W `W` after `SN` Enter and save IT_RATE_TYPE W.

#### F1-03 [U] Stock Report: typing G, I or P in a code box runs Group / Item / Product and takes the cursor; codes with these letters cannot be typed
- Severity: medium (the Gr Code / Pr Code / It Code filters cannot be typed for GO, OR, P1GLD, F1GLD...; the operator gets another summary)
- Scenario: Stock Report, click It Code, type `F1GLD` (or Gr Code `GO`, It Code `P1GLD`).
- Desktop (measured on the lab NextDm): the box keeps `F1GLD`; nothing runs until the Item button ([`F1-p1-stk-desk.png`](../evidence/final/F1-p1-stk-desk.png), [`F1-p2-stk-desk.png`](../evidence/final/F1-p2-stk-desk.png)).
- Web: `F1G` stays in the box, the G runs the Group summary and the cursor goes to the Group button, `LD` are lost; `P1GLD` keeps only `P`; Gr Code
  `GO` keeps only `G` and shows the Group grid ([`F1-p1-stk-gkey-web.png`](../evidence/final/F1-p1-stk-gkey-web.png)). Code: `app/(app)/reports/stock-report/page.tsx:126-150` runs KEY_DIMENSION
  "from every box of the form (RP_STOCK.cs:3959-3978)". The source has `KeyPreview = true` (`RP_STOCK.cs:2797`) and the G/I/P handler
  (`:3954-3987`), but the running desktop does not fire it while a code box has the cursor (form shown inside the MDI tab).
- Proposed plan row: "Stock Report: G/I/P typed in Gr/Pr/It Code (any text box) must stay in the box; the lab desktop keeps F1GLD typed and runs
  nothing (web page.tsx:126-150 runs Group on the G)."
- How to verify: type `F1GLD` in It Code, Item: one row F1 GOLD RING Op 2 / 21.000 ... Cl 9 / 75.150.

#### F1-04 [U] Tag label: the stone amount is printed without the thousands separator on the web
- Severity: low (print look)
- Scenario: Tag Print, book 041, voucher 00014 / 00029, Print > View.
- Desktop: `ORG00037 G.10.000 SN / 1,500 N.9.500 LP: 550` ([`F1-p2-tp-view-desk.png`](../evidence/final/F1-p2-tp-view-desk.png)). Web: `ORG100071 G.10.000 N.9.500 LP: 550 SN / 1500`
  ([`F1-p2-tp-label-web.png`](../evidence/final/F1-p2-tp-label-web.png)). Amounts under 1,000 look the same (`SN / 900`).
- Proposed plan row: "Tag label (BarPrint10): stone amount with Indian thousands separator as the desktop label (SN / 1,500)."

#### F1-05 [U] Cash Payment / Bank Payment: Enter after Employee goes to the Previous-voucher button on the web; the desktop goes to Save
- Severity: low-medium (one more Enter on the web opens the previous voucher instead of saving)
- Scenario: Cash Payment (and Bank Payment), one row, Esc/click to Employee, type `007`, Enter.
- Desktop: focus `BtnSave` (`&Save`), the next Enter saves (st.py log; [`F1-p2-cp-ready-desk.png`](../evidence/final/F1-p2-cp-ready-desk.png)). Web: focus `Previous voucher` (`<`)
  ([`F1-p2-cp-ready-web.png`](../evidence/final/F1-p2-cp-ready-web.png), [`F1-p2-bp-ready-web.png`](../evidence/final/F1-p2-bp-ready-web.png)). Not pressed further (it would leave the unsaved voucher).
- Proposed plan row: "Cash/Bank Payment: Enter on Employee goes to Save (desktop), not to the < (previous voucher) button."

### Notes (lab setup, recorded items, timings)

- LAB-SETUP (suspected / known): desktop Sales, Purchase Rtn and Cash Payment View `Error Found: Exception from HRESULT: 0x800A5023` (known);
  desktop Purchase View opens no visible preview (as P2); every desktop tag pick on Sales raises `Cannot open database "NextImage"` (Continue).
  Desktop label View (Tag Opening, Tag Print) and Gstr 2 preview work.
- Lab COL_MAST differences (data, no finding): desktop Next23 has no COL_MAST rows for TAG_DETL LCode / MMargin / MainMrp and Sales RtWith, so the
  desktop shows and walks those cells; the web backfill hides them (web MAIN_MRP 0 where I typed MainMrp 72,000 on the desktop B322 tag). TAG_IDTL:
  web hides KrAWt, KrA%, Disc%, DiscAmt; desktop shows them.
- Data, not code: web has no salary account (employee on BANKCHRG), web company/party State blank (GSTR 2 State Code blank), web return book PRT is
  a tax book, web GST input on its own account GSTINPUT.
- Desktop quirks (not for the web): after an Employee save the empty form cannot be left (lab blank-named employee 005); Esc in Tag Opening closes
  the form without asking (lost my first B322 tag try, nothing saved); a blank ItCode / AcCode Enter on a new grid row opens the help and Enter takes
  its first row (999 GOLD, ACCOUNTS FEES A/C.) on both apps; desktop Tag Stock opens with From = today.
- Closed rows seen working: P1-02/U306 (new row), P1-03/U305 (narration 100 on Tag Opening, Only Tag Entry, Purchase), P1-04/U307, P1-07/B273,
  P2-02/B280, P2-03/B281, P2-04, P2-05. Still: P1-05 (decided), web OP_STK 'Y' on Only Tag Entry.
- Web GSTR 2 PDF: pdftotext places the SGST and Total grand totals above the invoice row (layout extraction; not checked visually).
- Timings (web, after login; Playwright figures include a 0.35-1.2 s settle where noted): page open to idle about 1.0-1.3 s (2.1-2.5 s incl. 1.2 s
  settle) = **over 1 s**; Sales tag pick (type + Enter) 1.05 s incl. 0.4 s; Sales first save 0.19 s, **unchanged re-save 1.58 s**, reopen from the
  F1 list to `Loaded` 1.53 s (**over 1 s**); Purchase save 0.23 s; Purchase Rtn 0.15 s; reports 0.02-0.04 s; Gstr 2 PDF about 2.5 s. Desktop: Save
  -> Print Menu under 1.5 s, tag pick immediate (then the NextImage box), reports under 3 s.

### Data created

Desktop (Next23, 23/12/2023): RATE_MAST 23/12 (63,000 / 76,000); parties 000222 F1 CUSTOMER ONE (20), 000223 F1 SUPPLIER ONE (05), 000224 F1 WHOLESALER
ONE (20); employee 007 F1 EMPLOYEE ONE; item F1GLD F1 GOLD RING (GO, HSN 7113, labour 550); tax F1 `F1 GST 3%`; login F1USER (User); party openings 000222 30,000 Dr + 4 g Dr, 000223 15,000 Cr + 3 g Cr, 000224 10 g Dr; item opening F1GLD 2 pcs 21 g; Tag Opening
000/00010 ORG00034 (P1GLD, HuId F1HU01, Mrp 72,000; sold), 000/00011 ORG00035 (F1HU02), ORG00036 (stone SN); Sales 026/00029 (F1 WALKIN CUSTOMER,
ORG00034, 74,160 cash; re-saved unchanged); Purchase 041/00014 (ORG00037 F1HU03 + stone, ORG00038 F1HU04, loose 4 pcs 30 g); Only Tag Entry 015/00005
(ORG00039 F1HU05, ORG00040); Purchase Rtn 048/00012 (ORG00038, 51,375); Cash Payment 002/00006 (1,25,392); Bank Payment 010/00008 (cheque 007001,
1,25,392); TAG_PRINT_DATA scratch rows by Tag Print.
Web (tenant default, 01, 23/12/2026): RATE_MAST 23/12; parties 100239-100241 (same names); employee 007 (acct BANKCHRG); item F1GLD (saved first with a
wrong name / safe by my keys, corrected by edit); tax F1; login F1USER; same openings; Tag Opening TOP/00017 ORG100068 (sold), TOP/00018 ORG100069,
ORG100070 (stone added by edit after F1-01); Sales SL/00038 (re-saved unchanged); Purchase 041/00029 (ORG100071, ORG100072); Only Tag Entry TGN/00010
(ORG100073, ORG100074); Purchase Rtn PRT/00013 (saved with GST 3% first, edited to TAX FREE, 51,375); Payment PAY/00006; Bank Payment BKP/00012.

### Coverage

Walked on both: Daily Rate, Party (x3, blank save), Employee, Item (help, edit), Tax, Books (open), User Create (+ web login as User), Party Opening
(x3, reopen), Item Opening, Tag Opening (two vouchers, stone, edit), Sales (B322 make, reopen, re-save), Purchase (header, two lines, line stone
grid, tag grid with HuId and stone), Only Tag Entry, Tag Print (labels), Purchase Rtn, Cash Payment, Bank Payment; reports after each day: Ledger list,
Stock Report, Tag Stock; after P2 also Cash Bank and Gstr 2. Not done: F1/Ctrl+D matrix per box, page 2 of a long print, delete of the day's
vouchers (P6), desktop login as F1USER (restart), web purchase/payment prints, Purchase Rpt, ledger detail screens and the drill, desktop
Daily Rate fill on Sales by screen (the B322 tag was MRP-priced).


## Lane F2

## F2: final practical run, days F-P3 and F-P4 (Win(2), lane F2, 27 Dec 2026)

Desktop: NextDm Lite (`HDD_MAST.REF_NO = 'L'`), company 01, 2023-24 (Next23), dates **24/12/2023** (F-P3) and **26/12/2023** (F-P4). Web:
http://127.0.0.1:4001 built from main **000aaaccf** (`git -C C:/Users/DELL/wt/lab-build log --oneline -1` = `000aaaccf C10: the grid extras go; ...`),
company 01, 2026-27, dates **24/12/2026** and **26/12/2026**. Continues from F1 (parties F1 CUSTOMER ONE 000222/100239, F1 SUPPLIER ONE, F1 WHOLESALER
ONE, item F1GLD, tags). Helpers `lanes\F2\`. Pictures `evidence\final\F2-*-desk.png` / `-web.png`.

### URGENT (money, stock or tax wrong)

1. **F2-01 (Sales, silver bill priced 8 rupees higher on the web, 27 Dec 06:45):** Estimate, F1 CUSTOMER ONE, item ORS (SILVER ORNAMENTS) 1 pc
   20.000 g, no labour, rate filled from the 24/12 Daily Rate (silver 77,000/kg, SL group 616 per 10 g): both screens show **Rate 61.60**; the desktop
   computes **ItAmt 1,232** (20 x 61.60), the web **1,240** (20 x 62). Saved: desktop 032/00004 SL_DETL ITM_RATE 62.0 / ITM_AMT **1232** / NET 1232;
   web 032/00004 ITM_RATE 62.00 / ITM_AMT **1240** / NET 1240 (cash 1,232 typed, the web bill keeps Os 8). Cause: the web rounds the item rate by
   CO_SET.ITM_RATE_ROF (0 here) **before** multiplying (`web/apps/web/lib/lineRecalc.ts:198`, `roundingPolicy.ts:156`, server `computeLine` the same);
   the desktop multiplies the grid rate as it stands (`TR_SALE.cs:10920` = `Math.Round((NetWt + GhtWt) x Val(col 22), digits)`) and only the saved
   ITM_RATE is worked back and rounded (`TR_SALE.cs:18369-18386`). Lab build July 2025 (NextDm `TR_SALE.cs` same lines -121); both figures given.
   Every silver bill (rates per gram with paise) and any gold rate that is not a whole rupee per gram is affected. Details under F2-01.
2. **F2-02 (Sales from an approval, 27 Dec 07:35): the web imports the approval lines with ItRate / ItAmt blank**, so the bill is the labour and
   stone only: web SL/00044 (Apr No TUR/00018, ORG100070 6.400 g) came in as Net **4,420** (LbrAmt 3,520 + Oth 900), Tax 132.60, Total 4,553;
   desktop 026/00035 (Apr No 018/00009, ORG00036) filled ItRate **5,704**, ItAmt 36,506, Net **40,926**, Total 42,154. I saved the web bill with cash
   42,154 (Os -37,601, [`F2-p4-sa-ready-web.png`](../evidence/final/F2-p4-sa-ready-web.png), [`F2-p4-sa-saved-web.png`](../evidence/final/F2-p4-sa-saved-web.png)), then corrected it through the screen (reopen, Rate 5704, Update:
   PUT /api/sales/00044 200, now equal: [`F2-p4-fix-00044-saved-web.png`](../evidence/final/F2-p4-fix-00044-saved-web.png)). Cause: `web/apps/api/src/modules/sales/approvalImport.ts:142-190,212`
   prices an imported line only from **today's** RATE_MAST row (27/12/2026 has none); the desktop (`TR_SALE.cs` NextDm :20280-20330, Jun 2026 the same
   block) prices it from `DC_Main.RtView`, which the Daily Rate saved in the session sets (`MS_RATE.cs:2005`; here 26/12 = 57,040 -> 5,704). Same
   root as **P4-01** (still open on this path; the direct tag / item pick on Sales now takes the bill date's rate). In a shop that saved today's
   rate both fill; on any day without it the web bill silently loses the metal value. The Approval Isu itself priced the tags 5,704 on both.

### Day F-P3 "A busy counter" (desktop 24/12/2023, web 24/12/2026; desktop lock 06:10-06:40 and 06:52-07:00, released)

Daily Rate first: desktop 24/12/2023 gold 64,000 / silver 77,000 and 26/12/2023 62,000 / 75,000 (`Data Are Saved.` both, [`F2-p3-rate-save-desk.png`](../evidence/final/F2-p3-rate-save-desk.png));
web 24/12/2026 64,000 / 77,000 and 26/12/2026 62,000 / 75,000 (`Data Are Saved.`, POST /api/daily-rate 201; the 26/12 web row existed from P4 with the
same figures). Group grids equal: GO 58,880 / 57,040, FGL 64,000 / 62,000, SL 616 / 600, FSL 770 / 750, C5x 684-705-693.

Bills (desktop = web, every money figure the same unless said):

| Bill | Desktop | Web | Content | Result |
|---|---|---|---|---|
| cash, walk-in | 026/00030 | SL/00039 | party CASH SALES / WALKIN, name `F2 WALKIN CUSTOMER` (address question: No), loose F1GLD 1 pc 5.000 g, rate 5,888 (filled), labour 550/g = 2,750, Net 32,190, GST 965.70, Total 33,156, Upi/Cash 33,156 auto | PASS: SL_DATA 92 cols, SL_DETL 88, MAIN_STOCK 39 equal (codes only differ); AC_DATA / ROJ_MEL per account equal |
| card + UPI | 026/00031 | SL/00040 | F1 CUSTOMER ONE (typed `F1 CUST` + Enter = help, see lookup), loose 1 pc 5 g, Card 15,000 to CARD A/C (help of 2 accounts BANK A/C / CARD A/C on both), UPI 18,156 on BANK | PASS: UPI_DATA equal; UPI Type blank Enter moves on (P3-06 closed) |
| credit + discount + round-off | 026/00032 | SL/00041 | F1 CUSTOMER ONE, loose 1 pc 6 g = 38,628, Disc 500, GST 1,143.84 on 38,128, Total 39,271.84 -> 39,272 (Rof cell stays blank on both), cash 9,272, Os 30,000, CrDay 15 | PASS: BILL_OS_DATA equal; discount account 00076 / DISCOUNT 500 Dr |
| old gold | 026/00033 + URD 043/00007 | SL/00043 + URD 043/00011 | F1 CUSTOMER ONE, loose 1 pc 5 g = 33,156; Old Gold: OG 1 pc 4.000 g touch 85 fine 3.400 x 6,400 = 21,760; cash 11,396 | PASS: PR_DATA / PR_DETL equal except PR_DETL.URD_RATE_TYPE desktop `F`, web blank (low, no money); OLDGOLD 21,760 Dr in AC_DATA and ROJ_MEL on both (P3-07 stays closed) |
| silver (Estimate, no silver in the tax book) | 032/00004 | 032/00004 | F1 CUSTOMER ONE, ORS 1 pc 20.000 g, no labour, rate 61.60 filled on both, cash 1,232 | **DIFF F2-01 (URGENT)**: desktop ItAmt 1,232, web 1,240 (web bill Os 8) |
| two tags, IGST customer | 026/00034 | SL/00042 | C2 PUNE (Maharashtra, GST type I), tags ORG00039 / ORG100073 (HuId F1HU05, 8.000 g) and ORG00040 / ORG100074 (6.500 g), Net 93,351, IGST 3% 2,800.53 (one TAX_DATA row on both), Total 96,152, cash | PASS (rows equal; the web lists the two lines in the other order, content equal) |

- Every bill printed: web View of all six ([`F2-p3-b1-printpop-web.png`](../evidence/final/F2-p3-b1-printpop-web.png) ... [`F2-p3-b6-printpop-web.png`](../evidence/final/F2-p3-b6-printpop-web.png)): **U334 closed** (Invoice No `T1-00039`, the book's
  serial name, as `SalesBillA4Gst.xml` L747-751), **U335 closed** (heading = book name: `SALES` for SL, `ESTIMATE` for 032; desktop rule `{@RptTitle}` =
  BOOK_NAME, L752). IGST block, discount line, card, old gold (`Gold Amount`), outstanding all printed. The card + UPI bill prints Card 15,000 and no UPI
  line: the desktop file does not use `SL_DATA.UPI_AMT` (UseCount 0, L195) = SAME. The Estimate prints `Invoice No -00004` (032 has no serial name;
  desktop formula gives the same `-00004`). Desktop View: SalesBillA4Gst and SalesBillA4 both `Error Found: Exception from HRESULT: 0x800A5023` (LAB-SETUP,
  known; [`F2-p3-b1-view-desk.png`](../evidence/final/F2-p3-b1-view-desk.png), [`F2-p3-b5-view-desk.png`](../evidence/final/F2-p3-b5-view-desk.png)).
- Lookup check (part of a name + Enter): desktop Party Code `F1 CUST` + Enter opens the account help, unfiltered, first row selected; typing `F1 CUSTOMER`
  in the help jumps to F1 CUSTOMER ONE; Enter takes 000222 ([`F2-p3-lk-typed-desk.png`](../evidence/final/F2-p3-lk-typed-desk.png), [`F2-p3-lk-help-desk.png`](../evidence/final/F2-p3-lk-help-desk.png), [`F2-p3-lk-help2-desk.png`](../evidence/final/F2-p3-lk-help2-desk.png)). Web: the same
  help opens (first row selected), typing `F1 CUSTOMER` filters to the one row, Enter takes 100239 ([`F2-p3-lk-party-enter-web.png`](../evidence/final/F2-p3-lk-party-enter-web.png),
  [`F2-p3-lk-party-filter-web.png`](../evidence/final/F2-p3-lk-party-filter-web.png)) = PASS (the web help now filters by typing; P4 had seen it arrow-only). Item `RING` / `F1 GOLD` + Enter opens the item
  help on the web; exact code F1GLD takes the item on both.
- Address question for the walk-in: desktop focus No ([`F2-p3-b1-addrq-desk.png`](../evidence/final/F2-p3-b1-addrq-desk.png)), web No focused after the box settles ([`F2-p3-b1-addrq-web.png`](../evidence/final/F2-p3-b1-addrq-web.png)) = U315 stays fixed.
- Rate fill: the web filled 5,888 / 61.60 from the 24/12 rate although no Daily Rate exists for today 27/12/2026 = **P3-01 / P4-01 closed** on 000aaaccf.

After the day (24/12 only, F-P3 vouchers; SQL `lanes\F2\day.py 2023-12-24 2026-12-24`, `acc.py`):

| account | desktop Dr / Cr | web Dr / Cr |
|---|---|---|
| F1 CUSTOMER ONE | 1,07,316 / 77,316 | 1,07,324 / 77,316 (F2-01: +8) |
| C2 PUNE | 96,152 / 96,152 | equal |
| walk-in (00045 / WALKIN) | 33,156 / 33,156 | equal |
| cash | 1,51,208 / 0 | equal |
| bank (UPI) | 18,156 / 0 | equal |
| card | 15,000 / 0 | equal |
| sales gold | 0 / 2,28,549 | equal |
| sales silver | 0 / 1,232 | 0 / 1,240 (F2-01) |
| GST | 0 / 6,841.47 (TAX_DATA 9 rows) | equal (9 rows) |
| discount | 500 / 0 | equal |
| old gold | 21,760 / 0 | equal |
| two sides | 4,43,248 / 4,43,246.47 | 4,43,256 / 4,43,254.47 (the same 1.53 of bill round-offs on both) |

Stock of the day: F1GLD -6 pcs / -35.500 g, ORS -1 / -20.000 on both. Reports on the screens:
- Stock Report F1GLD 01/04-24/12, Item: Op 2 / 21.000, Pr 8 / 61.650, In 2 / 14.500, Ou 3 / 22.000, Sl 6 / 35.500, Cl 3 / 39.650 on **both** ([`F2-p3-stk-desk.png`](../evidence/final/F2-p3-stk-desk.png), [`F2-p3-stk-web.png`](../evidence/final/F2-p3-stk-web.png)).
- Tag Stock F1GLD Stock Tag: the same 3 tags (ORG00035 / ORG100069 8.250, ORG00036 / ORG100070 6.400, ORG00037 / ORG100071 10.000 / 9.500), 3 pcs 24.65 / 24.15 on both ([`F2-p3-tag-desk.png`](../evidence/final/F2-p3-tag-desk.png), [`F2-p3-tagstk-web.png`](../evidence/final/F2-p3-tagstk-web.png)).
- Cash Bank 24/12: the same five rows in the same order (Estimate 1,232, then 026/SL 33,156 walk-in, 9,272, 11,396, 96,152), movement 1,51,208 on both; openings differ (other data) ([`F2-p3-cb-desk.png`](../evidence/final/F2-p3-cb-desk.png), [`F2-p3-cb-web.png`](../evidence/final/F2-p3-cb-web.png)).
- Sales Report 24/12 (Sales Report button, credit-note question answered No on both): every bill and line equal except the Estimate (1,232 / 1,240);
  totals desktop 2,29,781 / 500 / 6,841 / 2,36,124, web 2,29,789.00 / 500.00 / 6,841.47 / 2,36,132.00 (F2-01 +8; the desktop prints the totals without
  paise) ([`F2-p3-sr-desk.png`](../evidence/final/F2-p3-sr-desk.png), [`F2-p3-sr-web.png`](../evidence/final/F2-p3-sr-web.png)). The desktop Sales Report has a **Cust Name** box (between Party Code and City); the web form has none (F2-03).
- Gst Report Gstr 1 24/12: invoices T1-00030..34 / T1-00039..43 with the same values, CGST/SGST 1.50 %, IGST 3 % on C2 PUNE; grand totals 2,28,049.00 /
  2,800.53 / 2,020.47 / 2,020.47 / 2,34,892.00 on both ([`F2-p3-gstr1-desk.png`](../evidence/final/F2-p3-gstr1-desk.png) with the lab company GST number masked, `F2-p3-gstr1-web.pdf`). Web State Code
  blank for the Gujarat parties (web data: party state blank, as F1 saw).

Timings (web): Sales page open to idle about 1.3 s incl. a 1.2 s settle; party code typed -> list 0.37 s; tag pick (type + Enter) **1.06 s**
(`F2-p3-b6`), help after a part name + Enter 0.71 s; save 0.17-0.23 s; print View popup about 3 s after the click (incl. a 2.5 s wait; P3: 0.1 s);
reopen by F1 0.01 s; reports 0.03-0.05 s; Gstr 1 PDF 2.6 s. Desktop: Save -> Print Menu about 1.5 s, tag pick at once then the NextImage box
(`Cannot open database "NextImage"`, Continue; LAB-SETUP, known), reports 1-3 s.

### Day F-P4 "Orders and approval" (desktop 26/12/2023, web 26/12/2026; desktop lock 07:01-07:28 and 07:47-07:55, released)

| Step | Desktop | Web | Content | Result |
|---|---|---|---|---|
| order with advance | 020/00014 | SOR/00015 | Ref F2O1, F1 CUSTOMER ONE, F1GLD 1 pc 10.000 g, rate **blank on both** (typed 5,704), labour rate **blank on both** (typed 450; the item's 550 is not offered on an order on either app), Net 61,540, cash advance 10,000, employee 001 | PASS money: SL_ORD_DATA 41 cols, SL_ORD_DETL 64, SL_ORD_ADJ 18 equal; AC_DATA / ROJ_MEL equal. Still **P4-04** (web lab COL_MAST hides DelDate and RtFix: desktop ORD_DEL_DATE 30/12/2023, RATE_FIX N; web none / Y). Desktop Enter stops on a blank DelDate cell until a date is typed ([`F2-p4-o1-r5-desk.png`](../evidence/final/F2-p4-o1-r5-desk.png)) |
| advance raised | 020/00014 edited | SOR/00015 edited | reopened with `<` (desktop twice, web Previous voucher twice, 1.0 s each), Upi/Cash 10,000 -> 15,000, Save / **Update** | PASS: AC_DATA 15,000 Dr cash / 15,000 Cr party on both, SL_ORD_ADJ rewritten |
| order to cancel | 020/00015 | SOR/00016 | Ref F2O2, 5.000 g, 5,704 / 450, Net 30,770, advance 5,000 | PASS |
| order cancelled with kasar | 081/00009 | ORC/00009 | OrdNo help, AdjAmt 5,000, Ksar 200, Paid 4,800 cash | PASS: AC_DATA party 5,000 Dr, cash 4,800 Cr, KASAR 200 Cr on both; SL_ORD_ADJ equal except the known names (INOUT_TYPE I/O, VCH_TYPE ODCAN/SADJ). Web Print Menu after save = desktop |
| three tags out on approval | 018/00009 | TUR/00018 | ORG00035/36/37 = ORG100069/70/71 (8.250 HuId F1HU02; 6.400 + stone 900; 10.000/9.500 HuId F1HU03 + stone 1,500), rate 5,704 filled on both, Net 51,596 / 40,926 / 61,188, Total Pcs 3 on both | PASS rows (APR_DETL, MAIN_STOCK equal; only APR_DETL.HM_ID_WT desktop 0, web 8.250 / 10.000: no money) |
| one back | 019/00008 | TRR/00011 | issue help, `All Item In This Voucher Import?` No on both, pick ORG00035 / ORG100069 | PASS (APR_DETL, MAIN_STOCK equal) |
| one sold | 026/00035 | SL/00044 | Apr No 00009 / TUR 00018, `All Approval Tag In This Voucher Import?` Yes, 2 rows, Ctrl+D on the ORG00037 / ORG100071 row (`This Row Record will Removed permantley ?` Yes on both; desktop then `Please Save This Voucher Then Effect....` and stale totals until the row is walked, web recalculates at once = P3-11 still), cash 42,154 | **DIFF F2-02 (URGENT)** web rate blank at import; after my correction money equal (Net 40,926, GST 1,227.78, 42,154). Still **P4-02**: MAIN_STOCK + leg TR_TYPE desktop S, web I; desktop SL_DETL TAG_NO `N` / OLD_SRNO 2, web ORG100070 / 1 (D7 Q36 note) |
| one still out | ORG00037 | ORG100071 | — | Approval Rpt Panding: only this tag, 1 pc 10.000 / 9.500 Oth 1,500 on both |
| piece delivered against the order | 026/00036 | SL/00045 | F1 CUSTOMER ONE, F1GLD 1 pc 10.000 g, rate 5,704, labour 550 (item) = 62,540, GST 1,876.20, Total 64,416, Ord No 00014 / 00015 advance 15,000, cash 49,416 | PASS: SL_DATA, SL_DETL, MAIN_STOCK, SL_ORD_ADJ equal; day book order-advance row 00020 / ORDADV 15,000 Dr on both. Desktop order help lists every party's pending order with the first row selected, typed number ignored; the web filters to the typed number (as P4) |

Reports after the day:
- Approval Rpt (party F1 CUSTOMER ONE): Panding ORG00037 / ORG100071 1 / 10.000 / 9.500 / 1,500 / 1; InOut 3 / 24.650 / 24.150 / 2,400, Out 3, In 2,
  Panding 1 on both ([`F2-p4-apr-pend-desk.png`](../evidence/final/F2-p4-apr-pend-desk.png), [`F2-p4-apr-inout-desk.png`](../evidence/final/F2-p4-apr-inout-desk.png), [`F2-p4-apr-ApprovalPanding-web.png`](../evidence/final/F2-p4-apr-ApprovalPanding-web.png), [`F2-p4-apr-ApprovalInOut-web.png`](../evidence/final/F2-p4-apr-ApprovalInOut-web.png); the web
  prints a detail and a group line per tag, as P4).
- Order Report: Advance 00014/00015 = 00015/00016 61,540 / 15,000 and 30,770 / 5,000; Adjust 15,000 / 15,000 / 0 and 5,000 / 5,000 / 0, total 20,000 /
  20,000 / 0; Order Report lines F1GLD 10.000 / 5,704 / 57,040 / 450 / 4,500 / 61,540 and 5.000 / 28,520 / 2,250 / 30,770 on both ([`F2-p4-or-adv-desk.png`](../evidence/final/F2-p4-or-adv-desk.png),
  [`F2-p4-or-adj-desk.png`](../evidence/final/F2-p4-or-adj-desk.png), [`F2-p4-or-rep-desk.png`](../evidence/final/F2-p4-or-rep-desk.png), [`F2-p4-or-OrderAdvance-web.png`](../evidence/final/F2-p4-or-OrderAdvance-web.png), [`F2-p4-or-OrderAdjust-web.png`](../evidence/final/F2-p4-or-OrderAdjust-web.png), [`F2-p4-or-OrderReport-web.png`](../evidence/final/F2-p4-or-OrderReport-web.png)).
- Stock Report F1GLD 01/04-26/12: Op 2 / 21.000, Pr 8 / 61.650, Ou 6 / 46.150, Sl 8 / 51.900, Cl 13.750 g on both; **In differs: desktop 3 / 22.750, web
  4 / 29.150** (1 pc / 6.400 g = the + leg of the approval tag sold, P4-02). The desktop row does not add up (2+8+3-6-8 pcs, 105.400-98.050 = 7.350 g against
  its Cl 13.750); the web row adds up ([`F2-p4-stk-desk.png`](../evidence/final/F2-p4-stk-desk.png), [`F2-p4-stk-web.png`](../evidence/final/F2-p4-stk-web.png)). P4-02 therefore moves a Stock Report column.
- Tag Stock F1GLD: tray = ORG00035 / ORG100069 only on both; desktop Apr Pending ORG00037 ([`F2-p4-tag-desk.png`](../evidence/final/F2-p4-tag-desk.png), [`F2-p4-tag-apr2-desk.png`](../evidence/final/F2-p4-tag-apr2-desk.png), [`F2-p4-tagstk-web.png`](../evidence/final/F2-p4-tagstk-web.png)).
- Cash Bank 26/12: the same five F2 rows (42,154, 49,416, Order Cancel 4,800 Cr, orders 15,000 and 5,000) on both, each app sorted by its own book names
  ([`F2-p4-cb-desk.png`](../evidence/final/F2-p4-cb-desk.png), [`F2-p4-cb-web.png`](../evidence/final/F2-p4-cb-web.png); web also lists other lanes' 26/12 rows).
- Sales Report 26/12: 026/00035-36 = SL/00044-45, Net 40,926 / 62,540, Tax 1,227.78 / 1,876.20 equal ([`F2-p4-sr-desk.png`](../evidence/final/F2-p4-sr-desk.png), [`F2-p4-sr-web.png`](../evidence/final/F2-p4-sr-web.png)); the web shows the
  approval bill with TagNo ORG100070 and a STONE line, the desktop with no tag number and no stone line (P4-02 / D7 Q36 TAG_NO `N`).
- Gst Report Gstr 1 26/12: T1-00035/36 = T1-00044/45, 40,926 / 613.89 / 613.89 and 62,540 / 938.10 / 938.10 on both ([`F2-p4-gstr1-desk.png`](../evidence/final/F2-p4-gstr1-desk.png) masked,
  `F2-p4-gstr1-web.pdf`; web also has V19's T1-00025).
- Books, F2 vouchers of 26/12 only: desktop AC_DATA 18 rows Dr 2,23,140.00 / Cr 2,23,139.98; web the same 18 rows Dr 2,23,140.00 / Cr 2,23,139.98; cash
  1,11,570 Dr / 4,800 Cr, F1 CUSTOMER ONE 1,11,570 / 1,11,570, sales 1,03,466 Cr, GST 3,103.98 Cr (TAX_DATA 4 rows), kasar 200 Cr on both. Stock F1GLD
  -3 pcs / -26.400 g / -25.900 net on both.
- Prints: desktop Sales Order View `Unhandled exception ... HRESULT: 0x800A5036` (Continue), Order Cancel View `0x800A5023` (LAB-SETUP, known);
  web Print Menu (Original / Duplicate / Triplicate, View / Print / Exit) after every save: Sales Order **P4-03 closed**, Order Cancel, Approval Isu / Rtn, Sales.

Timings (web): order save 1.56 s and approval saves 1.55 s including my 1.5 s wait (requests 0.1-0.2 s); Sales save 0.17-0.22 s; reopen of a
voucher with Previous 1.0 s per step (**about 1 s**); tag pick on Approval Isu 1.0-1.07 s incl. 0.4 s wait; order help -> Order Amt 1.68 s (**over 1 s**);
reports 2.5 s incl. 2.5 s wait. Desktop: approval import into the sale about 10-15 s (window busy), other steps under 2 s.

### Results sheet (section 4 lines, commit 000aaaccf, days F-P3 and F-P4)

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Company | Company | GST number and state decide CGST/SGST or IGST | measured | PASS 000aaaccf (C2 PUNE, GST type I: one IGST 3 % row 2,800.53 on both; Gujarat parties CGST/SGST 1.50 %) | — | F-P3 |
| Other | Daily Rate | the new rate fills on Sales, Order and Tag prices the same day | 24/12 64,000 / 77,000; 26/12 62,000 / 75,000 | PASS 000aaaccf (`Data Are Saved.`, grids equal; Sales and Approval Isu fill 5,888 / 5,704 / 61.60 from the bill date's rate on both: P3-01 / P4-01 closed for the direct pick) | Sales Order: rate not filled on either app (typed); approval import into Sales: DIFF F2-02 (P4-01 still on that path) | F-P3 F-P4 |
| Transaction | Sales | stock out, all tenders, old gold, order advance, balance due, print | 026/00030-00036, 032/00004 (web SL/00039-00045, 032/00004) | PASS 000aaaccf (cash walk-in, card + UPI, credit + discount + round-off, old gold URD, two tags IGST, order delivery: every SL/AC/TAX/ROJ/BILL_OS/UPI/MAIN_STOCK row equal); DIFF F2-01 (silver rate rounded before the amount, +8); DIFF F2-02 (approval import without rate); still P4-02 (TR_TYPE of the + leg, now visible in Stock Report In); still P3-11 (Ctrl+D recalculates at once on the web) | web View of all six P3 bills: U334 closed (`T1-00039`), U335 closed (book name heading); card + UPI bill prints no UPI line on either (rpt UseCount 0) = SAME; desktop SalesBillA4Gst / SalesBillA4 View `0x800A5023` (LAB-SETUP, known); web edit of SL/00044 (rate typed, Update) PASS | F-P3 F-P4 |
| Transaction | Sales (old gold) | linked URD purchase 043 | 043/00007 (web 043/00011) | PASS 000aaaccf (OG 1 pc 4.000 g, touch 85, fine 3.400 x 6,400 = 21,760; OLDGOLD in AC_DATA and ROJ_MEL on both) | desktop URD form opens on today's date (retyped), web on the bill date (P3/P4); desktop asks `Old Gold Purchase Print... ?` (No); PR_DETL.URD_RATE_TYPE F / blank (F2-03, low) | F-P3 |
| Transaction | Sales Order | advance in cash, order number on the customer copy, delivery date | 020/00014-00015 (web SOR/00015-00016) | PASS 000aaaccf (money, advance raised by edit 10,000 -> 15,000); still P4-04 (web lab COL_MAST: no DelDate, RATE_FIX Y) | P4-03 closed (Print Menu after save); desktop View `0x800A5036` (LAB-SETUP, known) | F-P4 |
| Other | Order Cancel | the advance goes back; the order is closed in Order Report | 081/00009 (web ORC/00009) | PASS 000aaaccf (Adj 5,000, Ksar 200, Paid 4,800 cash) | Print Menu = desktop; desktop View `0x800A5023` (LAB-SETUP) | F-P4 |
| ExtraTran | Approval Isu | tag leaves stock, shows in Approval Rpt and Tag Stock | 018/00009 (web TUR/00018) | PASS 000aaaccf (3 tags, rate 5,704 filled on both, Net equal; APR_DETL.HM_ID_WT 0 / 8.250 no money) | — | F-P4 |
| ExtraTran | Approval Rtn | tag is back and can be sold | 019/00008 (web TRR/00011) | PASS 000aaaccf (import No, pick from help, rows equal) | — | F-P4 |
| Report | Ledger Report | every voucher of the day | by SQL | PASS by SQL 000aaaccf (F1 CUSTOMER ONE 24/12: 1,07,316 / 77,316 desk, 1,07,324 / 77,316 web = F2-01; 26/12: 1,11,570 / 1,11,570 both; C2 PUNE, walk-in equal) | ledger screens not opened (time) | F-P3 F-P4 |
| Report | Stock Report | opening + in - out = closing | measured | PASS 000aaaccf F-P3 (all columns equal); F-P4: In 3 / 22.750 desk vs 4 / 29.150 web (P4-02), closing equal, the web row adds up | — | F-P3 F-P4 |
| Report | Tag Stock | exactly the tags in the tray | measured | PASS 000aaaccf (3 tags after F-P3; ORG00035 / ORG100069 after F-P4; Apr Pending ORG00037 on the desktop) | — | F-P3 F-P4 |
| Report | Sales Report | bill total, tax, tender and labour of each bill | measured | PASS 000aaaccf except F2-01 (Estimate 1,232 / 1,240); desktop totals printed without paise | desktop Crystal preview, web page; F2-04 (desktop Cust Name box) | F-P3 F-P4 |
| Report | Approval Rpt | open and returned pieces | measured | PASS 000aaaccf (Panding, InOut equal) | desktop previews open | F-P4 |
| Report | Order Report | open, sold and cancelled orders with their advance | measured | PASS 000aaaccf (Advance, Adjust, Order Report equal) | desktop previews open | F-P4 |
| Report | Cash Bank | closing cash equals the money counted | measured | PASS 000aaaccf (movement 1,51,208 on 24/12, F2 rows of 26/12 equal) | — | F-P3 F-P4 |
| Report | Gst Report | taxable value and tax per rate; equals the bills | measured | PASS 000aaaccf (Gstr 1 24/12 and 26/12 equal per invoice and in total) | desktop Gstr 1 preview (company GST number masked), web PDF | F-P3 F-P4 |

### Known DIFFs of P3 / P4 rechecked on 000aaaccf

| Row | Status |
|---|---|
| P3-01 (rate blank without a Daily Rate on the bill date) | **closed** for the Sales tag / item pick (filled 5,888 / 61.60 / 5,704 with no rate for today); **still there** for the approval import into Sales (F2-02) |
| P3-02 (`Creat New Addres ?` default) | **closed** (No focused on the web, = desktop) |
| P3-03 (Total Pcs counts the blank row) | **closed** on Sales (web Total 2 for two tags, [`F2-p3-b6-ready-web.png`](../evidence/final/F2-p3-b6-ready-web.png)); desktop Sales Order still counts it (2 for one line), the web order does not |
| P3-04 / B257 (old tags' KR_NET_WT) | not met (no pre-#587 tag used) |
| P3-05 (KR_NWT 2 decimals) | not met (no 3-decimal tag) |
| P3-06 (UPI Type help) | **closed** (blank UPI Type Enter moves on) |
| P3-07 (old gold account) | **closed** (OLDGOLD in both tables) |
| P3-08 / P3-09 (Cash Received grid, empty voucher) | not exercised on this day |
| P3-11 (row removal recalculates at once) | **still there** (Sales from approval: desktop `Please Save This Voucher Then Effect....` and stale totals; web recalculates) |
| P3-13 (Purchase tag row 2 TagNo) | not exercised |
| P4-01 (rate needs today's RATE_MAST) | **closed** for Sales / Approval Isu picks; **still there** in `approvalImport.ts` (F2-02) |
| P4-02 (approval + leg TR_TYPE I vs S) | **still there**; now also seen in Stock Report In (1 pc / 6.400 g) |
| P4-03 (Sales Order preview instead of Print Menu) | **closed** |
| P4-04 (web lab COL_MAST DelDate / RtFix) | **still there** (data: RATE_FIX Y, no ORD_DEL_DATE) |
| P4 small: web help does not filter by typing | **closed** (party help filters to F1 CUSTOMER ONE on typing) |
| P4 small: order help lists all / filters | still as P4 (desktop all parties, first row; web filtered) |

### Findings

#### F2-01 [B] Sales: the item rate is rounded by ITM_RATE_ROF before the amount on the web; a silver bill at 61.60/g is 8 rupees dearer
- Severity: high (money on every bill whose rate per gram has paise: silver always, gold when GR_RATE/10 is not whole)
- Scenario (both apps): Daily Rate 24/12 silver 77,000 (SL group 616 per 10 g). Sales, book Estimate (032), date 24/12, party F1 CUSTOMER ONE (000222 /
  100239), blank TagNo Enter, ItCode `ORS`, Pcs 1, GrWt 20, walk the row (no labour), Esc, cash 1,232, employee 001, Save.
- Desktop (expected): Rate cell 61.60, ItAmt **1,232.00**, Net 1,232 ([`F2-p3-b5-r2-desk.png`](../evidence/final/F2-p3-b5-r2-desk.png), [`F2-p3-b5-ready-desk.png`](../evidence/final/F2-p3-b5-ready-desk.png)); saved 032/00004 SL_DETL ITM_RATE 62.0,
  ITM_AMT 1232, NET_AMT 1232, AC_DATA sales silver 1,232 Cr. Source: `TR_SALE.cs:10920` amount = `Math.Round((NetWt + GhtWt) x Val(col 22), digits)` with the
  grid rate as shown; the saved ITM_RATE is worked back from the amount and rounded by MsItmRateRof (`:18369-18386`). NextDm (lab build July 2025) has the
  same lines.
- Web (actual): Rate cell 61.60, Amount **1,240** ([`F2-p3-b5-row1-web.png`](../evidence/final/F2-p3-b5-row1-web.png), log `Rate line 1 = 61.60` -> `Amount line 1 = 1240`); saved 032/00004 ITM_RATE 62.00,
  ITM_AMT 1240, NET 1240, SLVSALE 1,240 Cr, BILL_OS 8 with cash 1,232. Code: `web/apps/web/lib/lineRecalc.ts:198` (`rounding.roundItemRate(n(line.rate))` before
  `saleItemAmountRounded`) and `packages/core/src/roundingPolicy.ts:156` (ITM_RATE_ROF 0 here); the API's computeLine does the same (saved 1240).
- Evidence: SQL `SELECT ITM_RATE,ITM_AMT,NET_AMT FROM SL_DETL WHERE CO_BOOK='032' AND VCH_NO='00004'` on both; Sales Report 24/12 totals 2,36,124 / 2,36,132.
- Edition check: Lite company 01, Estimate book, ITM_RATE_ROF 0 on both CO_SET.
- Needed: compute ItAmt from the rate as it stands in the cell (61.60 x 20 = 1,232); keep rounding only the stored ITM_RATE the desktop way.
- Proposed plan row: "Sales line: ITM_AMT = weight x the grid rate (61.60), not x the rate rounded by ITM_RATE_ROF (62); lab F2: silver Estimate 032/00004
  1,240 on the web vs 1,232 (TR_SALE.cs:10920 vs web lib/lineRecalc.ts:198)."
- How to verify: the scenario; web Amount 1,232, saved ITM_AMT 1232, Os 0 with cash 1,232.

#### F2-02 [B] Sales from an approval (Apr No import): imported lines come without ItRate / ItAmt when today has no Daily Rate
- Severity: high when it happens (bill loses the metal value), but same root as P4-01; the lead / Mac decides whether it is a new row or P4-01 widened.
- Scenario: Daily Rate saved for 26/12 only (none for today 27/12/2026). Approval Isu 26/12 of three tags to F1 CUSTOMER ONE (rates fill 5,704 on both);
  Sales 26/12, party 000222 / 100239, Apr No 00009 / TUR 00018, `All Approval Tag In This Voucher Import?` Yes.
- Desktop: rows ORG00036 (6.400) and ORG00037 come in with ItRate 5,704, ItAmt 36,506 / 54,188, totals 1,02,114 ([`F2-p4-sa-imp-desk.png`](../evidence/final/F2-p4-sa-imp-desk.png)); after removing
  ORG00037 and walking: Net 40,926, Total 42,154. Source: `TR_SALE.cs` (NextDm) :20280-20330, rate from `DC_Main.RtView` when the line has no rate and no
  MRP; RtView = the last Daily Rate saved in the session (`MS_RATE.cs:2005`).
- Web: Rate and Amount blank on both rows, Net 4,420 / 7,000 (labour + stone only), totals 11,420 / 11,763 ([`F2-p4-sa-imported-web.png`](../evidence/final/F2-p4-sa-imported-web.png)); walking the rows does
  not fill it. Code: `web/apps/api/src/modules/sales/approvalImport.ts:142-144` (`rateDate = businessToday()`), `:183-190` (RATE_MAST of that date), `:212`.
- Evidence: web SL/00044 saved first with SL_DETL ITM_RATE 0 / ITM_AMT 0 / NET 4420 (corrected afterwards); APR_DETL TUR/00018 rows carry ITM_RATE 5704.
- Needed: price the imported line from the same rate the Sales tag pick now uses (the bill date's Daily Rate, P4-01 fix), or from the approval line's own
  ITM_RATE, so the import never brings a 0-rate gold line silently.
- Proposed plan row: "Sales Apr No import: lines priced only from today's RATE_MAST (approvalImport.ts:142-190); with no rate today the gold value is
  dropped (lab F2 SL/00044 Net 4,420 vs desktop 40,926). Use the rule of the P4-01 fix (bill date's rate) or the APR_DETL rate."
- How to verify: the scenario without a Daily Rate for today: imported rows show 5,704 and 36,506; save Net 40,926.

#### F2-03 [B] Old gold URD line: PR_DETL.URD_RATE_TYPE blank on the web, `F` on the desktop
- Severity: low (no money; a report that reads the URD rate type would differ). Desktop 043/00007, web 043/00011 (bill F-P3 b4): all other 95 columns equal.
- Proposed plan row: "Linked URD purchase from a sale: PR_DETL.URD_RATE_TYPE = the line's RTyp (F) as the desktop (043/00007), web saves blank."

#### F2-04 [G] Sales Report: the desktop form has a Cust Name box, the web form has none
- Severity: low. Desktop Sales Report shows `Cust Name` between Party Code and City ([`F2-p3-sr-dates-desk.png`](../evidence/final/F2-p3-sr-dates-desk.png), `RP_ALL.cs:5789-5794`); it filters the
  order layouts by SL_ORD_DATA.AC_NAME (`RP_ALL.cs:8401-8403`, `:9759-9761`). The web Sales Report fields stop at Party Code / City / Area / Item Type /
  Employ ([`F2-p3-sr-open-web.png`](../evidence/final/F2-p3-sr-open-web.png)); the web API already has the filter (`modules/reports/rpAll/filters.ts`). Approval Rpt and Order Report also show
  the box on the desktop ([`F2-p4-apr-open-desk.png`](../evidence/final/F2-p4-apr-open-desk.png), [`F2-p4-or-open-desk.png`](../evidence/final/F2-p4-or-open-desk.png); web not checked).
- Proposed plan row: "Sales Report (RP_ALL): Cust Name box as on the desktop (filters SL_ORD_DATA.AC_NAME, RP_ALL.cs:8401); web form has none."

### Notes (lab setup, quirks, incidents)

- LAB-SETUP (known): desktop Sales / Estimate / Order Cancel View `0x800A5023`, Sales Order View `0x800A5036` (Continue), tag pick `Cannot open
  database "NextImage"` (Continue). Report previews (Sales Report, Gstr 1, Approval Rpt, Order Report) work.
- Desktop quirks (not for the web): Esc from the Bank Name box closes the Sales form without a question (my first card + UPI bill was lost, nothing saved);
  F2 in the Sales grid opens Ledger Report; a typed tag in the Approval Isu help needs one more Enter in the cell; the desktop Daily Rate date box keeps
  the old date when typed with Home (End + Backspace works); weekday label stays Saturday on new vouchers (24/12/2023 was a Sunday).
- Web: approval tag picks log three 404 console errors (a side request, no visible effect); the approval import question is a browser confirm.
- Lab incidents (mine): web SL/00044 was first saved with the wrong money of F2-02 and corrected through the screen (Update); my web script typed
  `100239` into Ref No of SL/00044 (SL_DATA.BILL_NO 100239; desktop blank) and the web left SL_DATA.MOBILE blank where the desktop wrote the party's mobile
  (party set by the import; not checked further).
- The Gstr 1 desktop shots show the lab company's GST number; it is masked in [`F2-p3-gstr1-desk.png`](../evidence/final/F2-p3-gstr1-desk.png) and [`F2-p4-gstr1-desk.png`](../evidence/final/F2-p4-gstr1-desk.png).

### Data created

Desktop (Next23): RATE_MAST 24/12/2023 (64,000 / 77,000) and 26/12/2023 (62,000 / 75,000); Sales 026/00030 (F2 WALKIN CUSTOMER), 026/00031-00033
(F1 CUSTOMER ONE), 026/00034 (C2 PUNE, ORG00039 + ORG00040), 026/00035 (approval sale ORG00036), 026/00036 (order delivery); URD 043/00007; Estimate 032/00004;
Sales Order 020/00014 (adv raised to 15,000), 020/00015; Order Cancel 081/00009; Approval Isu 018/00009 (ORG00035/36/37); Approval Rtn 019/00008 (ORG00035).
ORG00037 still out on approval to F1 CUSTOMER ONE. Voucher 026/00031 first attempt not saved (form closed by Esc).
Web (tenant default, 01): RATE_MAST 24/12/2026 (new) and 26/12/2026 (re-saved, same figures); Sales SL/00039-00045 (SL/00044 corrected by Update),
URD 043/00011, Estimate 032/00004; Sales Order SOR/00015 (adv raised to 15,000), SOR/00016; Order Cancel ORC/00009; Approval Isu TUR/00018; Approval Rtn
TRR/00011. ORG100071 still out on approval.

### Coverage

Walked on both through the screens: Daily Rate x2, Sales (walk-in cash, card + UPI with the card help and the UPI panel, credit + discount + CrDay, old gold
with the linked URD form, silver on Estimate, two tags IGST, approval import with Ctrl+D, order delivery with the order help), lookup by part name, Sales
Order x2 + edit of the advance, Order Cancel with kasar, Approval Isu (3 tags), Approval Rtn (pick), reports after each day (Stock Report, Tag Stock incl.
Apr Pending on the desktop, Cash Bank, Sales Report, Gstr 1, Approval Rpt Panding / InOut, Order Report Advance / Adjust / Report), rows by SQL per voucher
(`lanes\F2\daycmp.sh`, `acc.py`, `day.py`). Prints: web View of every F-P3 bill; desktop View fails (LAB-SETUP). Not done: ledger report screens and the
drill, Purchase Rpt, F1/Ctrl+D matrix per box, page 2 of a long print, desktop login as a User, web Tag Stock Apr Pending button, the U315 timing case.
Desktop left on company 01 2023-24 main window ([`F2-p4-final-desk.png`](../evidence/final/F2-p4-final-desk.png)), lock released.


## Lane F3

## F3: final practical run, days F-P5, F-P6 and F-P7 (Win(2), lane F3, 27 Dec 2026)

Desktop: NextDm Lite (`HDD_MAST.REF_NO = 'L'`, lab build July 2025), company 01, 2023-24 (Next23), dates **27/12/2023** (F-P5), **28/12/2023** (F-P6),
**29/12/2023** (F-P7). Web: http://127.0.0.1:4001 built from main **000aaaccf** (`git -C C:/Users/DELL/wt/lab-build log --oneline -1` =
`000aaaccf C10: the grid extras go; rows, columns and Print Menu as on the desktop (#613)`), company 01, 2026-27, dates 27/12/2026, 28/12/2026,
29/12/2026. Continues from F1/F2 (F1 WHOLESALER ONE 000224 / 100241, F1 SUPPLIER ONE 000223 / 100240, F1 CUSTOMER ONE 000222 / 100239, item F1GLD,
F1USER). Helpers `lanes\F3\` (desktop `d.py` / `st.py` guarded, shots of the DataCare window only, cropped at y 728; web `run.mjs` step walker +
`w1s.txt`, `fjv.txt`, `fjvs.txt`, `con.txt`, `con2.txt`; `cb.mjs`, `cbedit.mjs`, `wprt.mjs`, `wdel.mjs`, `wled.mjs`, `wrep.mjs`; SQL read-only
`sqd.sh`, `sqj.py`, `snap.py`, `xcmp2.py` (rows paired by LEDR_KEY tail / SR_NO), `bal.py`). Pictures `evidence\final\F3-*-desk.png` / `-web.png`.

### URGENT (money, fine, stock or tax wrong)

**None.** No money, fine, stock-weight or tax figure moved differently on days F-P5, F-P6 and F-P7: every voucher posted the same AC_DATA, ROJ_MEL_DATA, TAX_DATA, CASH_DATA and MAIN_STOCK gross / net on both apps, and the two sides of the three days are Dr 77,058.10 / Cr 77,058.37 on both. Closest items: F3-04 (credit-note fine of a loose line, desk 0 / web 1.200, medium, Mac decides) and F3-01 (Wh Sales TAG_GWT / TAG_NWT 0 on the web). The only balance gap is F2-01 (+8 on F1 CUSTOMER ONE, carried from F-P3).

### Daily Rates (both apps, before the days)

Desktop 27/12/2023 63,000 / 76,000, 28/12/2023 63,500 / 76,500, 29/12/2023 64,000 / 77,000 (`Data Are Saved.` each; 27/12 saved again last so the
session rate is the F-P5 day's); web 27/12/2026 (= today's real date), 28/12/2026, 29/12/2026 with the same figures (`Data Are Saved.`, POST
/api/daily-rate 201). Group grids equal (27/12: 916 / GO 57,960, FGL 63,000, C5x 676 / 696 / 684, FSL 760, SL 608; [`F3-p5-rate-typed-desk.png`](../evidence/final/F3-p5-rate-typed-desk.png),
[`F3-rate-2712-typed-web.png`](../evidence/final/F3-rate-2712-typed-web.png)). RATE_MAST 8 rows per day on the desktop, 9 on the web (web group V3G = data).

### Day F-P5 "Wholesale" (desktop 27/12/2023, web 27/12/2026; desktop locks 07:44-07:58, 08:01-08:10, 08:17-08:27 (LANE=F3), each released)

| Step | Desktop | Web | Content | Result |
|---|---|---|---|---|
| Wh Sales in fine + fine received + rate cut (one voucher) | 034/00008 | WHS/00022 | F1 WHOLESALER ONE (Op 10.000 g Dr); issue tag ORG00035 / ORG100069 (F1GLD 8.250, HuId F1HU02) touch 92 + West 1 = **7.673**; loose F1GLD 1 pc 4.000 g touch 92 + West 1 = **3.720** with stone SN 1 pc KrWt 0.2, Weight 0.2 (typed), Rate 1,000 = OthAmt **200**; receive 999 3.000 g touch 100 = 3.000; rate cut Ac Fine Cr **2.000** x 1gm Rate **6,300** = Ac Amt Dr **12,600**; Vch Desc `F3 WHOLESALE DAY F-P5` | PASS: Tot Fine Cr 5.000, Tot Fine Dr 11.393, Os Fine 6.393, Net 12,800 Rec, labels Cl 12800.00 : Dr Amt / 16.393 : Dr Gold equal at every step ([`F3-p5-w1-ratecut-desk.png`](../evidence/final/F3-p5-w1-ratecut-desk.png), [`F3-p5-w1-ratecut-web.png`](../evidence/final/F3-p5-w1-ratecut-web.png)); rows SL_IDTL 1, MAIN_STOCK 3, RATE_CUT_DATA 1, RATE_CUT_ISU 2, RATE_CUT_REC 1, AC_DATA 6, ROJ_MEL_DATA 6 equal column by column (LEDR_KEY tails 01/02/17/18/23/29 equal) except RATE_CUT_ISU.TAG_GWT / TAG_NWT of the tag row (desk 8.25, web 0: F3-01, low); tag labour 4,538 shown at pick and blanked by the walk on the desktop, 0 on the web (recorded B248) |
| Fine Jv gold | 078/00007 | FJV/00009 | DR F1 SUPPLIER ONE 1.500; CR F1 WHOLESALER ONE 1.000 + 0.500 | PASS: AC_DATA 4 rows equal (both split the DR into 1.000 + 0.500, signs, IT_TYPE G); reopen merges the CR rows into 1.500 on the desktop ([`F3-p5-fjv-reopen-desk.png`](../evidence/final/F3-p5-fjv-reopen-desk.png)); label during entry `: Fine` (desktop) vs `16.393 : Dr Fine` (web) = P5-05 recorded; web It Desc of the CR rows blank (my keys, desktop typed) |
| Fine Jv silver | 078/00008 | FJV/00010 | DR F1 WHOLESALER ONE 0.500; CR F1 SUPPLIER ONE 0.500 | PASS (AC_DATA 2 rows, IT_TYPE S, equal). Web now shows the Print Menu after save (P5: voucher in page) |
| Balance paid by bank | 005/00007 | BKR/00009 | F1 WHOLESALER ONE 12,800, chq 556688, HDFC BANK, clearing 27/12, remark `F3 WH BALANCE BY BANK` | PASS: CASH_DATA, AC_DATA (101/102), ROJ_MEL equal; same Enter path (AcCode > It Desc > Bank Name > Chq Ac Name > Chq No > Clearing > Amount > Charges > Kasar); party label 12800.00 : Dr Amt (desk). Web BKR/00009 was saved first without remark/bank name (my script), corrected by reopen + Update (PUT 200) |
| Contra cash to bank | 017/00009 | CON/00011 | BANK Dr 10,000 / CASH Cr 10,000 | PASS (AC_DATA equal; row 1 DR, CrAmt then DrAmt on Enter on both) |
| Contra bank to cash + unequal save | 017/00010 | CON/00012 | CASH Dr 3,000 / BANK Cr 3,000; first Save with one row | PASS: both refuse with `You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....` (desktop box, cursor on Print; web banner, POST 400); after row 2 the save posts; the web banner is replaced by `Contra posted — Voucher #12` = **U329 closed** ([`F3-p5-con2-saved-web.png`](../evidence/final/F3-p5-con2-saved-web.png); the red text stays only while the voucher is being corrected, before the save) |

Prints: desktop Print Menu after every save; desktop Wh Sales View works ([`F3-p5-w1-view-desk.png`](../evidence/final/F3-p5-w1-view-desk.png)): items `F1 GOLD RING` without tag number or (N); web WhSalesBill
([`F3-p5-w1-bill-web.png`](../evidence/final/F3-p5-w1-bill-web.png)): `F1 GOLD RING` twice, no tag number, no (N), no Bill Type row = **U327 closed**. Two print differences remain (F3-02): the web prints the
stone sub-row `STONE 1 0.200 Rate 1,000.00 200.00` and Bill Oustanding Purchase Fine **5.000** where the desktop leaves it blank (Sales Fine 6.393, Sales Amt 12,800 on both).

After the day (27/12 only, SQL `bal.py 12-27`): F1 WHOLESALER ONE money 0 / gold -4.893 (Dr side grows 4.893) / silver 0.500 Dr on both; F1 SUPPLIER ONE gold 1.500 Cr /
silver 0.500 Cr movement on both; cash -7,000 on both; bank +19,800 on both (the web day also has BKR/00005 500 of another lane); sales 12,600 Cr, other charges 200 Cr on
both. Totals after the day: F1 WHOLESALER ONE 0 / 14.893 g Dr / 0.500 Dr silver on both; F1 SUPPLIER ONE 15,000 Cr / 1.500 Cr gold / 0.500 Cr silver on both; F1 CUSTOMER
ONE 60,000 Dr desk / 60,008 web (F2-01, still). Every F-P5 voucher balances (Dr = Cr) on both. Reports on the screens:
- Ledger Report list `F1` ([`F3-p5-ledr-list-desk.png`](../evidence/final/F3-p5-ledr-list-desk.png), [`F3-p5-ledr-list-web.png`](../evidence/final/F3-p5-ledr-list-web.png)): the three F1 parties equal (CUSTOMER 60,000 / 60,008 = F2-01). Party detail F1 WHOLESALER ONE
  ([`F3-p5-ledr-detail-desk.png`](../evidence/final/F3-p5-ledr-detail-desk.png), [`F3-p5-ledr-detail-web.png`](../evidence/final/F3-p5-ledr-detail-web.png)): the same 9 rows (Op 10.000 Dr, Wh Sales 4 rows, Fine Jv 3 rows, Bank Received), Bal Amt -12,600 / -12,800 Dr,
  Bal Gold -8.000 ... -14.893 Dr, totals 12,800 / 12,800 and 6.500 / 21.393 on both. Drill from the row to the voucher works on both (desktop opens a Wh Sales tab,
  web `/txn/wholesale-sale?vchNo=00022`); **back differs** (F3-03).
- Stock Report F1GLD 01/04-27/12, Item ([`F3-p5-stk-desk.png`](../evidence/final/F3-p5-stk-desk.png), [`F3-p5-stk-web.png`](../evidence/final/F3-p5-stk-web.png)): Op 2 / 21.000, Pr 8 / 61.650, Ou 6 / 46.150, Sl 10 / 64.150, Cl -2 / 1.500 on both;
  In 3 / 22.750 desk vs 4 / 29.150 web = P4-02 (still).
- Tag Stock F1GLD Stock Tag: empty on both (ORG00035 / ORG100069 sold here, ORG00037 / ORG100071 out on approval) ([`F3-p5-tag-stock-desk.png`](../evidence/final/F3-p5-tag-stock-desk.png)); desktop Out Tag lists
  `WSALE 00008 27/12/2023 ORG00035` ([`F3-p5-tag-out-desk.png`](../evidence/final/F3-p5-tag-out-desk.png)).
- Cash Bank 27/12 cash ([`F3-p5-cb-desk.png`](../evidence/final/F3-p5-cb-desk.png), [`F3-p5-cb-web.png`](../evidence/final/F3-p5-cb-web.png)): Contra 00009 / 00011 10,000 Cr, Contra 00010 / 00012 3,000 Dr, movement -7,000 on both (openings differ by lab data).
- Gst Report: no GST movement on the day on either app (Wh Sales posts no tax).

Timings (web, my fixed waits included): Wh Sales page open 2.4 s incl. 1.2 s settle (**about 1.2 s, over 1 s**); party help pick ~0.8 s; Wh Sales save button to Print
Menu 1.26 s incl. 1.2 s wait (POST < 0.1 s); Fine Jv / Contra saves 1.24-1.30 s incl. 1.2 s; Bank Received party pick 1.23 s incl. 0.6 s wait (**about 0.6 s**), save
1.55 s incl. 1.5 s; ledger drill 2.6 s incl. 2.5 s wait; bill View popup 3.05 s incl. 3 s wait. Desktop: Save -> Print Menu about 1 s, tag pick at once, Crystal View
about 5 s, reports 1-3 s.

### Day F-P6 "Things go wrong" (desktop 28/12/2023, web 28/12/2026; desktop locks 08:20-08:43, 09:02-09:08 (LANE=F3), each released)

Daily Rate 28/12 saved again on the desktop first (session rate = the day's; `Data Are Saved.`). Note: 28/12/2026 is one day after today's real date; the web takes
the future date on Daily Rate, Sales and Credit Note (as the desktop takes any date inside its year); only the web Gst Report warns
`Please Check Voucher Date in Entry Because Entry Date > Curent Date... Book = Sales And VchNo = 00046....` (an alert, then the report runs) - lab calendar, no finding.

| Step | Desktop | Web | Content | Result |
|---|---|---|---|---|
| date outside the year refused | new 026 bill on 26/12/2026 | SL bill typed 01/04/2027 | Save | PASS: `You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...` on both (desktop box, cursor on Print [`F3-p6-e-outyear-desk.png`](../evidence/final/F3-p6-e-outyear-desk.png); web banner, POST 400, then the same bill saved on 28/12/2026) |
| bill saved with wrong party, rate | 026/00037 | SL/00046 | party F1 WHOLESALER ONE (wrong), F1GLD loose 1 pc 1.000 g, rate filled 5,842 typed over **5,900** (wrong), labour 550/g, GST 3 %, credit; Net 6,450, GST 193.50, Total 6,644 | PASS: SL_DATA 92, SL_DETL 89, MAIN_STOCK, AC_DATA, TAX_DATA, ROJ_MEL, BILL_OS equal (codes / VCH_TYPE / July 2025 LEDR_KEY tails only) |
| wrong rate corrected | same | same | reopen (desktop `<`, NextImage box Continue; web F1 on Voucher No), Rate 5,842, walk, Save / Update | PASS: Net 6,392, GST 191.76, Total 6,584 on both, all tables equal ([`F3-p6-a1-ready-desk.png`](../evidence/final/F3-p6-a1-ready-desk.png), [`F3-p6-a1-ready-web.png`](../evidence/final/F3-p6-a1-ready-web.png)) |
| wrong party corrected | same | same | Party Code 000224 -> 000222 / 100241 -> 100239 | PASS: every leg, TAX_DATA party, BILL_OS and MAIN_STOCK AC_CODE moved on both; label 60000.00 : Dr Amt (desk) |
| wrong weight corrected | same | same | GrWt 1.000 -> 1.200, walk | PASS: ItAmt 7,010, labour 660, Net 7,670, GST 230.10, Total 7,900 on both; **SL_DETL.KR_NET_WT and MAIN_STOCK.KR_NWT 1.2 on both = P6-01 closed**; desktop quirk: TBL_CODE goes NULL after the rate and weight edits and back to 001 after the party edit (lab build July 2025; web keeps 001) |
| bill deleted and entered again | 026/00038 | SL/00047 | F1 CUSTOMER ONE, F1GLD 0.100 g, 584 + 55 = 639, GST 19.17, 658; Delete, then the same bill again | PASS: `Are You Sure To Delete This Voucher now?` Yes -> `Delete Success.` on both (desktop boxes, web browser dialogs), the new bill takes **00038 / 00047 again**, rows equal; DELETE_DATA 2 rows on both (SR 0 bill 658, SR 1 line 639 `ItCode / F1GLD   TagNo / N`), user ABC / admin |
| piece returned with its bill | Credit Note 346/00012 | 346/00004 | Sale Bill 00037 / Orig Bill SL 00046, `All Sales Tag In This Voucher Import?` Yes | PASS money: Net 7,670, GST 230.10, Total 7,900, Os 7,900; AC_DATA 4 legs, TAX_DATA 2 (sign -), ROJ_MEL equal. **DIFF F3-04**: MAIN_STOCK + row and SL_DETL_RTN of the loose line: ITM_FINE / KR_FINE desk **0**, web **1.200** |
| piece returned without its bill | new Credit Note (not saved) | new Credit Note (not saved) | sold tag ORG00040 / ORG100074 typed in the receive grid | SAME (P6-04): both accept the tag with no message (desktop with RecCode ORG fills `GOLD ORNAMETNS`, weights blank [`F3-p6-nb-rec2-desk.png`](../evidence/final/F3-p6-nb-rec2-desk.png); web the same row, weights blank); cancelled on both |
| delete sale with its return | 026/00037 | SL/00046 | Delete | as recorded (WEB-CHANGE): desktop asks `Are You Sure To Delete This Voucher now?` (answered **No**, desktop source has no check, P6 measured the damage); web asks the same, then refuses `This bill cannot be deleted: its goods came back on Credit Note 00004 (book 346) of 28/12/2026. Delete that voucher first.` (DELETE 400, bill kept) |
| delete purchase with a used tag | 041/00014 | 041/00029 | Delete (tag ORG00037 / ORG100071 out on approval, ORG00038 / ORG100072 returned) | PASS: both refuse before any question `You Cant Delete This Voucher Because  Tag Use in Sales Transection....` |
| delete order used in a sale | 020/00014 | SOR/00015 | Delete | PASS: both go to `Are You Sure To Delete This Voucher now?` (answered No on both, nothing deleted) |
| delete approval with a return | 018/00009 | TUR/00018 | Delete | PASS: both refuse `You Cant Delete this Voucher Because This Voucher Is Approval Returne....` |
| User old-date rule | by source (no desktop User login: needs a restart) | F1USER | web login as F1USER: Daily Rate 26/12/2026 re-saved (62,000 / 75,000, POST 201, [`F3-p6-user-rate-web.png`](../evidence/final/F3-p6-user-rate-web.png)); SL/00038 (23/12/2026) reopened and saved unchanged (PUT 200, [`F3-p6-user-sale-web.png`](../evidence/final/F3-p6-user-sale-web.png)) | PASS: before/after snapshot of SL/00038 (SL_DATA, SL_DETL, MAIN_STOCK, AC_DATA 5, TAX_DATA 2, ROJ_MEL 2): **0 business columns changed** (only row_id); Delete button enabled for a User (Lite: no rights grid). Desktop: no date rule by user type (P6, MS_RATE / TR_SALE) |

Prints: desktop Print Menu after every save; web Print Menu after every Sales save = **P6-05 closed** (P6: the invoice opened at once). Desktop Credit Note View works
([`F3-p6-b-view-desk.png`](../evidence/final/F3-p6-b-view-desk.png), company GST number masked); web Credit Note print ([`F3-p6-b-print-web.png`](../evidence/final/F3-p6-b-print-web.png)): **Mobile 9000000901 now printed, Other Charg blank** = U331 (mobile /
Other Charg part) closed; still different as recorded in U331: web Total row Taxable 7,670.00 (desk 0.00), amount in words and HSN table (desk none); the web also prints the item
name twice (`N - F1 GOLD RING` and a small `F1 GOLD RING` under it) and no receiver State / GSTIN rows (web party state is blank = lab data).

After the day (28/12 vouchers only): F1 CUSTOMER ONE +657.90 on both (bill 658 + sale 7,900 - credit note 7,900.10); sales 639 Cr net, GST 19.17 Cr net on both; no cash or bank.
Two sides of the day: **Dr 16,458.10 / Cr 16,458.37 on both** (the same 0.27 of unposted round-off paise). Reports on the screens:
- Stock Report F1GLD 01/04-28/12 ([`F3-p6-stk-desk.png`](../evidence/final/F3-p6-stk-desk.png), [`F3-p6-stk-web.png`](../evidence/final/F3-p6-stk-web.png)): Op 2 / 21.000, Pr 8 / 61.650, Ou 6 / 46.150, Sl 12 / 65.450, Cl -3 / 1.400 on both;
  In 4 / 23.950 desk vs 5 / 30.350 web (P4-02 still, +1 pc 6.400 g; the credit note's 1.200 g is in both).
- Gst Report Gstr 1 28/12 ([`F3-p6-gstr1-desk.png`](../evidence/final/F3-p6-gstr1-desk.png) masked, `F3-p6-gstr_1-2026-12-28-2026-12-28.pdf`): T1-00037 / T1-00046 7,670 / 115.05 / 115.05 / 7,900, T1-00038 / T1-00047 639 /
  9.59 / 9.59 / 658 on both; the credit note CR-00012 / CR-00004 prints **positive and adds** on the lab desktop (Grand Total 15,979 / 239.69 / 16,458) and **negative and subtracts**
  on the web (639 / 9.59 / 658) = B298 (closed: old lab Gstr_1.rpt), note only.
- Tag Stock: no F1GLD tag moved on the day (tray stays empty on both).

Timings (web): Sales page open 2.8 s incl. 1.2 s settle (**1.6 s, over 1 s**); party typed -> picked 1.1 s incl. 0.5 s wait; save 0.15-0.24 s; reopen by F1 0.01 s; correction
PUT 0.17-0.24 s; credit note import + save 2.0 s incl. 2 s wait; web print popup 3.06 s incl. 3 s wait. Desktop: save -> Print Menu about 1.5 s; **reopen with `<` 3-15 s**
because of the NextImage box (LAB-SETUP, known: `Cannot open database "NextImage" requested by the login`, Continue); Credit Note View about 8 s.

### Day F-P7 "Closing" (desktop 29/12/2023, web 29/12/2026; desktop lock 08:55-09:09 (LANE=F3), released)

Daily Rate 29/12 saved again on the desktop first. Vouchers (desktop = web, every row equal; CASH_DATA, AC_DATA, ROJ_MEL compared column by column, only book
names / VCH_TYPE / codes differ):

| Step | Desktop | Web | Content | Result |
|---|---|---|---|---|
| Cash Received | 001/00009 | RCT/00016 | F1 CUSTOMER ONE 5,000, remark `F3 CASH REC` | PASS (AC_DATA 101/102, CASH_DATA, ROJ_MEL equal; desktop labels 264163.00 : Dr Balance (cash), 60657.90 : Dr Amt (party)); desktop receipt View `Error Found: Exception from HRESULT: 0x800A5023 Click Ok to Exit.` ([`F3-p7-cr-view-desk.png`](../evidence/final/F3-p7-cr-view-desk.png), LAB-SETUP known) |
| Bank Received | 005/00008 | BKR/00010 | F1 CUSTOMER ONE 2,000, chq 556699, HDFC BANK, clearing 29/12 | PASS |
| Cash Payment | 002/00007 | PAY/00007 | F1 SUPPLIER ONE 4,000 | PASS (105/106) |
| Bank Payment | 010/00009 | BKP/00013 | F1 SUPPLIER ONE 6,000, chq 007002, SBI; Chq Ac Name filled with the payee on both | PASS (107/108, CHQ_PRINT_NAME `F1 SUPPLIER ONE` on both) |
| Contra to the bank | 017/00011 | CON/00013 | BANK Dr / CASH Cr 5,000 | PASS (101/202) |

(The web remarks of the four cash/bank vouchers were added by reopen + Update after my script left them blank; PUT 200 each.)

Closing checks:
- **Cash Bank against the day's cash** ([`F3-p7-cb-cash-desk.png`](../evidence/final/F3-p7-cb-cash-desk.png), [`F3-p7-cb-print-desk.png`](../evidence/final/F3-p7-cb-print-desk.png), [`F3-p7-cb-CASH-web.png`](../evidence/final/F3-p7-cb-CASH-web.png), `F3-p7-cb-CASH-print-web.pdf`): cash 29/12 Payment 4,000 Cr, Receipt 5,000 Dr,
  Contra 5,000 Cr = movement **-4,000 on both** (desktop op 2,64,163 -> cl 2,60,163; web op 4,14,325 -> cl 4,10,325, openings = lab data). Bank ([`F3-p7-cb-bank-desk.png`](../evidence/final/F3-p7-cb-bank-desk.png),
  [`F3-p7-cb-BANK-web.png`](../evidence/final/F3-p7-cb-BANK-web.png)): Bank Payment 6,000 Cr, Bank Received 2,000 Dr, Contra 5,000 Dr = **+1,000 on both**. Prints: desktop preview titled `Ledr Report From 29/12/2023 To
  29/12/2023` (as P7), web PDF `Cash and Bank Report From 29/12/2026 To 29/12/2026` (the web follows RCB-021 / RP_CASH_BANK.cs:3547-3586; lab rpt title = LAB-SETUP suspected,
  note only); same lines, remarks under each line, Transaction Total and Closing Balance.
- **Tag Stock against the tray**: F1GLD Stock Tag empty on both (no F1 tag in the tray; ORG00037 / ORG100071 still out on approval) ([`F3-p5-tag-stock-desk.png`](../evidence/final/F3-p5-tag-stock-desk.png),
  [`F3-p7-tagstk-web.png`](../evidence/final/F3-p7-tagstk-web.png)); web print `Tag Wise Stock As on Date 29/12/2026` (empty body, `F3-p7-tag-print-web.html`).
- **Stock Report** F1GLD 01/04-29/12 ([`F3-p7-stk-desk.png`](../evidence/final/F3-p7-stk-desk.png), [`F3-p7-stk-web.png`](../evidence/final/F3-p7-stk-web.png)): grid as after F-P6 (In 4 / 23.950 desk vs 5 / 30.350 web = P4-02). **Prints agree**: desktop
  `Item Wise Stock From Date 01/04/2023 To 29/12/2023` F1GLD Op 2 / 21.000, In 13 / 92.000, Out 18 / 111.600, Cl -3 / 1.400 ([`F3-p7-stk-print-desk.png`](../evidence/final/F3-p7-stk-print-desk.png)); web PDF the same
  figures (`F3-p7-stk-print-web.pdf`). The desktop print ignores the It Code box and lists every gold item (as P7); the web print lists every gold item too.
- **Sales Report** 27-29/12 ([`F3-p7-sr-rep2-desk.png`](../evidence/final/F3-p7-sr-rep2-desk.png), [`F3-p7-sr-web.png`](../evidence/final/F3-p7-sr-web.png)): 026/00037 = SL/00046 7,670 / 0 / 230.10 / 7,900 and 026/00038 = SL/00047 639 / 0 / 19.17 / 658, totals
  8,309 / 0 / 249(.27) / 8,558 on both; desktop question `Sales Return (Creditnote) Report` Yes shows the credit-note report ([`F3-p7-sr-rep-desk.png`](../evidence/final/F3-p7-sr-rep-desk.png): 346/00012 7,670 / 230.10 /
  7,900). Desktop Wh Sales report ([`F3-p7-sr-wh-desk.png`](../evidence/final/F3-p7-sr-wh-desk.png)): 034/00008 2 pcs 12.250 / 11.393 / 200 (dates printed MM/dd/yy `12/27/23` on the lab desktop, desktop quirk).
- **Purchase Rpt** 23-29/12, party F1 SUPPLIER ONE ([`F3-p7-pr-rep-desk.png`](../evidence/final/F3-p7-pr-rep-desk.png), [`F3-p7-pr-rep-web.png`](../evidence/final/F3-p7-pr-rep-web.png)): 041/00014 = 041/00029 2,93,358 / 8,800.74 / 3,02,159; return 048/00012 =
  PRT/00013 51,375; totals 3,44,733 / 8,801 / 3,53,534 on both.
- **Gst Report**: Gstr 1 of 28/12 on both (F-P6 above, per invoice equal; credit-note sign = B298, closed, note only). No GST on 27/12 or 29/12.
- **Ledger Report** ([`F3-p7-ledr-list-desk.png`](../evidence/final/F3-p7-ledr-list-desk.png), [`F3-p7-ledr-cust-desk.png`](../evidence/final/F3-p7-ledr-cust-desk.png), [`F3-p7-ledr-print-desk.png`](../evidence/final/F3-p7-ledr-print-desk.png), [`F3-p7-ledr-detail-web.png`](../evidence/final/F3-p7-ledr-detail-web.png), `F3-p7-ledr-web.pdf`): F1 CUSTOMER ONE
  closing **53,657.90 Dr desk / 53,665.90 Dr web** (the +8 is F2-01, still), gold 4.000 Dr on both; every F-P5..F-P7 row equal (Wh Sales, Fine Jv, bank, bills, credit
  note, receipts). Desktop `Ledr` print asks `Hz Repor With Gold and Silver....` (Yes: `Ledger With Gold and Silver From 01/04/2023 To 29/12/2023`). The web Account Summary
  list runs to today (27/12/2026), so it still shows the F1 balances before the future-dated 28-29/12 vouchers (60,008 / 15,000 Cr) - lab calendar, no finding.
- **Data Refresh > Account (web, tenant default, preview only, no Apply)**: preview `BANK_RECONCILE: replace 0 row(s) with 57 derived from the ledger` (one POST
  `/data-refresh-account/preview`, nothing written); family checks (`F3-p7-dr-detail-web.txt`): Wholesale 13 match / 8 differs (older WHS MAIN_USER), Fine Jv 10 / 0, Contra 4 / 9
  (older HD_VCH_NO / MAIN_USER), Cash/Bank 46 / 0, Sales 26 / 24 / 1 unverified (older day-book keys), Sales Return 10 / 0 / 8 unverified: **every F3 voucher matches** except
  Credit Note 346/00004 `unverified` (`the tax account was request-typed (TAX_MAST has no TAX_AC)`, as the other credit notes). Desktop Data Refresh not run (forbidden).
- **Backup**: not run (rule); covered by B1-B4 on copies.

Books after the three days (AC_DATA 27-29/12 F3 vouchers): **Dr 77,058.10 / Cr 77,058.37 on both** (the same 0.27 round-off paise). Totals: F1 WHOLESALER ONE 0 / 14.893 g Dr /
0.500 silver Dr on both; F1 SUPPLIER ONE 5,000 Cr / 1.500 g Cr / 0.500 silver Cr on both; F1 CUSTOMER ONE 53,657.90 / 53,665.90 Dr (F2-01), 4.000 g Dr; F-P7 day cash -4,000,
bank +1,000 on both; F-P5..F-P7 cash -11,000, bank +20,800 on both (web bank day 27/12 also holds another lane's BKR/00005).

Timings (web): cash/bank page open 2.4-2.5 s incl. 1.2 s settle (**1.2 s, over 1 s**); party typed -> picked 1.20-1.24 s incl. 0.6 s wait; save 1.54-1.57 s incl. 1.5 s wait
(POST < 0.1 s); reports 0.03-0.05 s after the button; Data Refresh preview 6.1 s incl. 6 s wait; family check 2.5 s each. Desktop: saves under 1.5 s; previews 3-7 s.

### Results sheet (section 4 lines, commit 000aaaccf, days F-P5, F-P6, F-P7)

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Other | Daily Rate | the new rate fills on Sales, Order and Tag prices the same day | measured | PASS 000aaaccf (27/12 63,000 / 76,000, 28/12 63,500 / 76,500, 29/12 64,000 / 77,000; grids equal, `Data Are Saved.` on both; Sales filled 5,842 from 28/12 on both) | PASS 000aaaccf (F1USER on the web re-saved the old-date 26/12/2026 rate, POST 201; desktop: no rule by user type, by source) | F-P5 F-P6 F-P7 |
| Transaction | Wh Sales | fine out, fine in, rate cut, balance in money and fine | measured; print View works | PASS 000aaaccf (034/00008 = WHS/00022: tag + loose with stone, receive 999, rate cut 2.000 x 6,300 = 12,600; every money / fine / stock row equal; U325, U326 closed); DIFF F3-01 (RATE_CUT_ISU.TAG_GWT / TAG_NWT 0 on the web); F3-05 (detail grid ItName / ItAmt stops); U324 as decided (PsWt, FixWst% stops) | PASS 000aaaccf (desktop Print Menu + View; web Print Menu + View; reopen by the ledger drill on both); U327 closed; DIFF F3-02 (print: stone sub-row, outstanding Purchase Fine 5.000) | F-P5 |
| ExtraTran | Fine Jv Entry | fine balance of both parties; Ledger Report in fine | measured | PASS 000aaaccf (078/00007-08 = FJV/00009-10, gold and silver, rows equal; desktop reopen merges equal rows) | PASS 000aaaccf (web Print Menu after save); P5-05 label still recorded | F-P5 |
| Transaction | Bank Received | bank rises; cheque number and date | measured | PASS 000aaaccf (005/00007 = BKR/00009 12,800; 005/00008 = BKR/00010 2,000; same Enter path) | — | F-P5 F-P7 |
| Transaction | Contra Entry | cash to bank and back; both books agree | measured | PASS 000aaaccf (017/00009-11 = CON/00011-13; unequal save refused with the same text) | PASS 000aaaccf (**U329 closed**: refusal text replaced by `Contra posted — Voucher #12` after the save) | F-P5 F-P7 |
| Transaction | Sales | stock out, all tenders, old gold, order advance, balance due, print | measured; desktop View LAB-SETUP | PASS 000aaaccf (026/00037 = SL/00046 saved with wrong party and rate; 026/00038 = SL/00047) | PASS 000aaaccf (rate, party and weight corrected after saving: all rows equal after each, **P6-01 closed** KR_NET_WT 1.2 on both; out-of-year date refused with the same text; delete + re-entry reuses 00038 / 00047, DELETE_DATA equal; delete of a sale whose credit note stays: web refuses (recorded WEB-CHANGE), desktop asks (No); **P6-05 closed**: Print Menu after save; F1USER re-saved SL/00038 unchanged, 0 business columns moved) | F-P6 F-P7 |
| Transaction | Sales Return | piece back in stock, refund or balance, tax taken back | measured; desktop Credit Note View works | PASS 000aaaccf money (346/00012 = 346/00004 import of the corrected bill: 7,670 + 230.10 = 7,900, AC/TAX/ROJ equal); DIFF F3-04 (loose line fine: desk 0, web 1.200); sold tag typed without its bill accepted on both (P6-04 SAME) | U331: mobile and Other Charg closed; Total-row Taxable, words, HSN table stay as recorded | F-P6 |
| Transaction | Purchase | delete when a tag is used | measured | PASS 000aaaccf (041/00014 / 041/00029: both refuse `You Cant Delete This Voucher Because  Tag Use in Sales Transection....`, tag on approval / returned) | — | F-P6 |
| Transaction | Sales Order | delete when adjusted in a sale | measured | PASS 000aaaccf (020/00014 / SOR/00015: `Are You Sure To Delete This Voucher now?` on both, No) | — | F-P6 |
| ExtraTran | Approval Isu | delete when returned | measured | PASS 000aaaccf (018/00009 / TUR/00018: `You Cant Delete this Voucher Because This Voucher Is Approval Returne....` on both) | — | F-P6 |
| ExtraTran | Approval Rtn | issue help | measured | — | **U332 closed** (web: blank Isu No Enter opens the help, Esc returns to Isu No) | F-P7 |
| Company | User Create | log in as that user | web F1USER | PASS 000aaaccf (F1USER: old-date rate and unchanged re-save allowed; Delete button on) | desktop User login not run (restart) | F-P6 |
| Transaction | Cash Received | customer balance falls, cash rises, receipt prints | measured; receipt View LAB-SETUP | PASS 000aaaccf (001/00009 = RCT/00016) | desktop View `0x800A5023` (LAB-SETUP known); web receipt print not opened | F-P7 |
| Transaction | Cash Payment | supplier or expense, cash falls | measured | PASS 000aaaccf (002/00007 = PAY/00007) | — | F-P7 |
| Transaction | Bank Payment | bank falls; cheque number and date | measured | PASS 000aaaccf (010/00009 = BKP/00013; Chq Ac Name = payee on both) | — | F-P7 |
| Report | Cash Bank | closing cash equals the money counted | measured; print works | PASS 000aaaccf (27/12 cash -7,000; 29/12 cash -4,000, bank +1,000 on both) | PASS 000aaaccf (desktop preview, web PDF; **U330 closed**: digits `29122026` accepted in the date boxes); print title `Ledr Report` (lab desktop) vs `Cash and Bank Report` (web, RCB-021) note only | F-P5 F-P7 |
| Report | Ledger Report | every voucher of the day, running balance, drill | measured; print works | PASS 000aaaccf (F1 list and F1 WHOLESALER / F1 CUSTOMER detail in money and fine row by row; drill to the voucher on both); DIFF F3-03 (back from the drilled voucher) | PASS 000aaaccf (desktop Ledr print with gold and silver; web PDF) | F-P5 F-P7 |
| Report | Stock Report | opening + in - out = closing | measured; print works | PASS 000aaaccf except In (P4-02 still: desk 4 / 23.950, web 5 / 30.350 after F-P6); closing equal | PASS 000aaaccf (desktop print = web PDF: F1GLD Op 2 / 21.000, In 13 / 92.000, Out 18 / 111.600, Cl -3 / 1.400) | F-P5 F-P6 F-P7 |
| Report | Tag Stock | exactly the tags in the tray | measured | PASS 000aaaccf (F1GLD tray empty on both; desktop Out Tag lists WSALE 00008 ORG00035) | web print opened (empty body); desktop print not opened | F-P5 F-P7 |
| Report | Sales Report | bill total, tax, tender and labour of each bill | measured; print works | PASS 000aaaccf (27-29/12: 8,309 / 249.27 / 8,558 on both; credit-note report on Yes) | desktop preview, web page | F-P7 |
| Report | Purchase Rpt | the same for purchases and returns | measured; print works | PASS 000aaaccf (23-29/12 F1 SUPPLIER: 3,44,733 / 8,800.74 / 3,53,534 on both) | desktop preview, web page | F-P7 |
| Report | Gst Report | taxable value and tax per rate; equals the bills | measured; print works | PASS 000aaaccf (Gstr 1 28/12 per invoice equal); credit-note sign in the print = B298 (closed, note only) | desktop preview (GST number masked), web PDF | F-P6 |
| Company | Data Refresh | the check finds nothing on a clean day | web only | PASS 000aaaccf (Account preview only, no Apply; every F3 voucher `match` in its family; 346/00004 `unverified` like the other credit notes) | desktop not run (rule) | F-P7 |
| Company | Data Backup | the file restores with the same totals | web only | not run on tenant default (rule): covered by B1-B4 | — | — |

### Known DIFFs of P5 / P6 / P7 rechecked on 000aaaccf

| Row | Status |
|---|---|
| P5-01 / U324 (Wh Sales grid stops) | **as decided**: the web now walks ItName and HuId like the desktop; PsWt and FixWst% still stop (decided: shown by default in the March 2026 source); NetFine has no stop on the web (lab COL_MAST WH_ISU NetFine N on the web) |
| P5-02 / U325 (balance label wording) | **closed** (`: Amt` / `10.000 : Dr Gold` / `: Silvr`, [`F3-p5-w1-ratecut-web.png`](../evidence/final/F3-p5-w1-ratecut-web.png)) |
| P5-03 / U326 (rate cut amount as a hint) | **closed** (Ac Amt Dr 12600.00 in its box) |
| P5-04 / U327 (print tag number and "(N)") | **closed** (item name only, no Bill Type row); new small print items in F3-02 |
| P5-05 (Fine Jv / Contra label during entry) | still there (recorded, lab build July 2025; no web change) |
| P5-06 / U329 (Contra refusal banner stays) | **closed** after the save (the text stays while the voucher is being corrected) |
| P5-07 / U330 (digits in the Cash Bank date) | **closed** (`29122026` accepted) |
| P5-08 (desktop T-book old gold grid by mouse) | not exercised (record only) |
| P5 small: desktop stone Weight stays 0 after KrWt | settled: **same on both** (KrWt 0.2 with KrLs% blank leaves Weight blank on both; Weight = KrWt x KrLs% / 100, TR_WH_SALE.cs:7511-7517, web wholesaleDetail.ts follows) |
| P5 small: web Total Pcs counts the blank row (P3-03) | closed on Sales (F2); not seen on Wh Sales |
| P6-01 (KR_NET_WT after a weight correction) | **closed** (1.2 on both) |
| P6-02 / U331 (Credit Note print) | **partly closed**: Mobile and Other Charg now as the desktop; Total-row Taxable, amount in words, HSN table remain as recorded; web prints the item name twice and no receiver State / GSTIN (web party state blank = data) |
| P6-03 / U332 (Approval Rtn help Esc) | **closed** |
| P6-04 (sold tag typed without bill) | SAME (both accept) |
| P6-05 (Sales opens the invoice at once) | **closed** (Print Menu) |
| P6: delete of a sale whose return stays | as recorded (WEB-CHANGE): web refuses with its English text, desktop asks |
| P7-01 / B298 (Gstr 1 credit-note sign) | closed (old lab rpt): seen again on 28/12 (desktop +, web -), note only |
| P7-02 (desktop Stock grid leaves out a credit note) | not reproduced: the desktop grid counted this credit note (In 3 -> 4, +1.200) |
| P7-03 (desktop Remark cell off the Enter path) | as recorded; I typed the remarks in the It Desc box on the desktop |
| P4-02 (approval + leg TR_TYPE, Stock Report In) | still there (In 1 pc / 6.400 g more on the web every day) |
| F2-01 (silver rate rounded before multiply, B341) | still in the balances (F1 CUSTOMER ONE +8 on the web); no paise rate met in F3 (5,842 / g) |
| B340 (Tag Opening stone by Weight) / B342 (Apr No import price) | not met (stones typed by KrWt in Wh Sales on both; no approval import) |

### Findings

#### F3-01 [B] Wh Sales: a picked tag's RATE_CUT_ISU.TAG_GWT / TAG_NWT are saved 0 on the web; the desktop saves the tag's gross and net
- Severity: low-medium (no money or fine; the tag's own weight on the issue line is lost - the desktop uses col 98/99 for the tag weight on reopen and its reports; every web
  WHS tag row so far has 0: WHS/00004, 00008-00012, 00017, 00019, 00020, 00022)
- Scenario (both apps): Wh Sales, party F1 WHOLESALER ONE (000224 / 100241), TagNo ORG00035 / ORG100069 (F1GLD 8.250 g), Enter along the row, Touch 92, West% 1, Save.
- Desktop (expected): 034/00008 RATE_CUT_ISU row 1 `TAG_GWT 8.25, TAG_NWT 8.25` (P5's 034/00006 ORG00029 7.7 / 7.7, 034/00005 ORG00020 6.5 / 6.0). Source: the tag pick fills
  `mSG[Row, 98]` / `[Row, 99]` from the tag (`TR_WH_SALE.cs:10323-10325`, also :10553-10575, :10626-10653) and the save writes `dataRow3["TAG_GWT"] / ["TAG_NWT"]` (`:13100-13101`).
- Web (actual): WHS/00022 RATE_CUT_ISU row 1 `TAG_GWT 0, TAG_NWT 0` (all other 76 columns equal). The read side knows the column (`web/apps/api/src/modules/sales/wholesaleStoredLines.ts:13,73`
  `tagGrossWt`) but the tag pick / save does not fill it.
- Evidence: [`F3-p5-w1-tag-desk.png`](../evidence/final/F3-p5-w1-tag-desk.png), [`F3-p5-w1-tag-web.png`](../evidence/final/F3-p5-w1-tag-web.png); SQL `SELECT VCH_NO,TAG_NO,ITM_GWT,TAG_GWT,TAG_NWT FROM RATE_CUT_ISU WHERE CO_BOOK='034' AND TAG_NO NOT IN ('N','')` (desk 4 rows, all
  filled) / web `"RATE_CUT_ISU" ... "CO_BOOK"='WHS'` (13 tag rows, all 0).
- Edition check: Lite Wh Sales, tag issue line (no Pro branch around :10323).
- Needed: on a tag pick (and approval / order import) set the line's tag gross / net = the tag's BAR_DETL gross / net and save them into RATE_CUT_ISU.TAG_GWT / TAG_NWT.
- Proposed plan row: "Wh Sales tag line: TAG_GWT / TAG_NWT from the picked tag (TR_WH_SALE.cs:10323-10325, saved :13100-13101); web saves 0 (lab F3 WHS/00022 ORG100069: desk 8.25 / 8.25)."
- How to verify: the scenario; RATE_CUT_ISU of the new voucher has TAG_GWT 8.25 / TAG_NWT 8.25.

#### F3-02 [U] Wh Sales bill print: the web prints the stone sub-row, the zero Kasar/Cash/Card/Chq rows, and Purchase Fine 5.000 in Bill Oustanding
- Severity: low (print look; totals equal)
- Scenario: Wh Sales 034/00008 / WHS/00022 (above), Print Menu > View (desktop Crystal `WhSalesBill`; web WhSalesBill popup).
- Desktop: issue rows `F1 GOLD RING` x2, no stone line; summary rows Isu / Rec Fine, Rate Cut Rate 6300.00, Bill Total, **Bill Oustanding: (blank) 6.393 (blank) 12800.00**; opening /
  closing balances below ([`F3-p5-w1-view-desk.png`](../evidence/final/F3-p5-w1-view-desk.png)).
- Web: an extra line `STONE 1 0.200 Rate 1,000.00 200.00` under row 2; rows Kasar Fine 0.000 / 0.000, Cash Amount, Card Amount, Chq Amount, Kasar Amount 0.00; **Bill Oustanding
  5.000 6.393 0.00 12,800.00** ([`F3-p5-w1-bill-web.png`](../evidence/final/F3-p5-w1-bill-web.png)). Mac: check `extraction_output/rpt_xml/WhSalesBill.xml` (section suppression and the outstanding Purchase Fine formula).
- Proposed plan row: "Wh Sales print (WhSalesBill): no stone sub-row, zero settlement rows suppressed, Bill Oustanding Purchase Fine blank as the desktop preview (lab F3 034/00008 vs WHS/00022)."

#### F3-03 [U] Ledger Report: Exit from a voucher opened by the drill returns to the account list on the web, to the party's ledger on the desktop
- Severity: low-medium (a trained operator checks several vouchers of one party: on the web the filter and the party are lost each time)
- Scenario: Ledger Report, type `F1`, double click F1 WHOLESALER ONE, double click the Wh Sales row 00008 / 00022, then the voucher's Exit.
- Desktop: the voucher opens in its own tab ([`F3-p5-ledr-drillvch-desk.png`](../evidence/final/F3-p5-ledr-drillvch-desk.png)); Exit closes it and the Ledger Report tab shows the same F1 WHOLESALER ONE detail ([`F3-p5-ledr-back-desk.png`](../evidence/final/F3-p5-ledr-back-desk.png));
  Back1 then returns to the filtered list.
- Web: `/txn/wholesale-sale?vchNo=00022&coBook=WHS` opens ([`F3-p5-ledr-drillvch-web.png`](../evidence/final/F3-p5-ledr-drillvch-web.png)); Exit (and browser Back) go to `/reports/account-ledger` with the Account Summary of
  all accounts, the `F1` search and the party detail gone ([`F3-p5-ledr-back-web.png`](../evidence/final/F3-p5-ledr-back-web.png)).
- Proposed plan row: "Ledger Report drill to a voucher: Exit returns to the ledger detail it came from (party, dates, search kept) as the desktop tab does; web returns to the unfiltered Account Summary."
- How to verify: the scenario; after Exit the web shows the F1 WHOLESALER ONE detail with its 9 rows.

#### F3-04 [B] Credit Note import of a loose line: the web puts back fine 1.200, the desktop 0 (it copies the sale line's KR_FINE)
- Severity: medium (stock fine column of MAIN_STOCK and SL_DETL_RTN.ITM_FINE differ; gross / net / money / tax equal). Not marked URGENT: the weight and money are equal
  and the desktop's 0 looks like its own gap; the Mac decides which way.
- Scenario: Sales Gold Tax Invoice, F1 CUSTOMER ONE, loose F1GLD 1 pc 1.200 g (touch 0 so Fine = net), saved (026/00037 / SL/00046: MAIN_STOCK - ITM_FINE 1.2, KR_FINE 0 on
  **both**). Credit Note, party 000222 / 100239, Sale Bill 00037 / Orig Bill SL 00046, `All Sales Tag In This Voucher Import?` Yes, Save.
- Desktop (expected by its source): 346/00012 MAIN_STOCK + row `ITM_FINE 0, KR_FINE 0`, SL_DETL_RTN `ITM_FINE 0` (the MK1 loose returns 346/00010, 00011 also 0; tag returns 346/00009
  keep 10.0). Source: the whole-bill import fills col 18 Fine from the sale line's **KR_FINE** (`TR_SALE_RTN.cs:16595`, NextDm :16470) except for one customer's registration with a
  touch (`:16581-16588`, ITM_FINE); the save writes ITM_FINE and KR_FINE from col 18 (`:14039`, `:14055`).
- Web (actual): 346/00004 MAIN_STOCK + row `ITM_FINE 1.200, KR_FINE 1.200`, SL_DETL_RTN `ITM_FINE 1.200` ([`F3-p6-b-import-desk.png`](../evidence/final/F3-p6-b-import-desk.png), [`F3-p6-srt-import-import-web.png`](../evidence/final/F3-p6-srt-import-import-web.png)).
- Evidence: SQL `SELECT CO_BOOK,VCH_NO,TAG_NO,ITM_GWT,ITM_FINE,KR_FINE FROM MAIN_STOCK WHERE CO_BOOK='346'` on both; `snaps\b-d.json` / `b-w.json` (`xcmp2.py`: only this and codes differ).
- Edition check: Lite Credit Note, normal path (the registration branch is not this laptop's).
- Needed: decide with the source: either the web copies KR_FINE of the sale line as the desktop does (0 for a loose line here), or the desktop gap is recorded and the web keeps ITM_FINE.
- Proposed plan row: "Credit Note whole-bill import: col 18 Fine = sale line KR_FINE (TR_SALE_RTN.cs:16595); web uses ITM_FINE (lab F3 346/00004 loose F1GLD 1.2 g: web fine 1.200, desk 0). Mac decides."
- How to verify: the scenario; MAIN_STOCK / SL_DETL_RTN fine of the credit note equal the decided rule on both.

#### F3-05 [U] Wh Sales stone detail grid: the desktop shows and stops in ItName and ItAmt (and Disc% / DiscAmt); the web goes ItCode > Pcs and Rate > NetAmt
- Severity: low (two to four extra Enter stops per stone row on the desktop; amounts equal)
- Scenario: Wh Sales, loose F1GLD row, GrWt 4 Enter opens the detail, ItCode `SN` Enter, Pcs 1, KrWt 0.2, Weight 0.2, Rate 1000, Enter to the end of the row.
- Desktop: ItCode > **ItName (STONE)** > Pcs > KrWt > KrLs% > Weight > Con% > P/W > Rate > **ItAmt 200.00** > **Disc%** > **DiscAmt** > NetAmt > next row ([`F3-p5-w1-st1-desk.png`](../evidence/final/F3-p5-w1-st1-desk.png),
  [`F3-p5-w1-st4-desk.png`](../evidence/final/F3-p5-w1-st4-desk.png); `mSG_IDTL[Row, 4]` = DM_NAME `TR_WH_SALE.cs:7497`).
- Web: ItCode > Pcs > KrWt > KrLs% > Weight > Con% > P/W > Rate > NetAmt > next row; no ItName column in `WholesaleDetailPanel.tsx:24-42` ALL_COLUMNS; ItAmt computed, not on the
  path; Disc% / DiscAmt hidden by the web lab COL_MAST TAG_IDTL (F1 note) ([`F3-p5-w1-st3-web.png`](../evidence/final/F3-p5-w1-st3-web.png)).
- Proposed plan row: "Wh Sales detail grid: ItName (DM_NAME) column after ItCode and ItAmt on the Enter path as the desktop (TR_WH_SALE.cs:7497); check COL_MAST TAG_IDTL for Disc%/DiscAmt."

#### F3-06 [U] Wh Sales: with two issue rows and the detail panel used, the web issue grid scrolls row 1 under the header
- Severity: low (look; the row is still there)
- Web WHS/00022 before save ([`F3-p5-w1-ratecut-web.png`](../evidence/final/F3-p5-w1-ratecut-web.png)): row 1 shows only the TagNo box `ORG100069` over the header line, its other cells hidden; rows 2-3 normal. Desktop shows both
  rows ([`F3-p5-w1-ratecut-desk.png`](../evidence/final/F3-p5-w1-ratecut-desk.png)).
- Proposed plan row: "Wh Sales issue grid at 1366x768: keep row 1 visible below the sticky header after the detail panel closes."

### Notes (lab setup, quirks, incidents)

- **Lab incident (mine, web):** my first web Wh Sales run used a step file copied from lane P5 (19/12/2026, P1 WHOLESALE TRADERS, P1GLD 20.5 g) and saved **WHS/00022** for
  100237 (500 Dr / OTHCHRG 500 Cr / gold 19.065 issue). Found at once, deleted through the screen (`Are You Sure To Delete This Voucher now?` Yes -> `Delete Success.`, DELETE 200,
  [`F3-incident-whs22-open-web.png`](../evidence/final/F3-incident-whs22-open-web.png), [`F3-incident-whs22-after-web.png`](../evidence/final/F3-incident-whs22-after-web.png)); AC_DATA / MAIN_STOCK of it 0 rows; the number 00022 was then used by my real F-P5 voucher.
- Lab incident (mine, web): a contra try with my keys out of step posted `POST /api/contra 201` with no amounts; nothing is left in AC_DATA or CASH_DATA for CON/00012 before the
  real CON/00012 (the empty voucher rule removed it).
- Desktop keying slips (no data left): Fine Jv row 2 took ACCOUNTS FEES A/C from the help (Enter on a blank AcCode), corrected by typing 000224 in the cell; Esc in the
  Contra grid closed the form without a question (as F2 saw on Sales); clicking at the Daily Rate position while the Reports ribbon was up opened Ledr Report (closed with Exit).
- LAB-SETUP (known): desktop receipt View `0x800A5023`; every reopen of a Gold Tax Invoice raises `Cannot open database "NextImage" requested by the login` (Continue); the box
  sometimes comes 5-10 s late. Crystal previews of Wh Sales, Credit Note, Gstr 1, Cash Bank, Sales, Purchase, Ledger, Stock all work.
- Desktop quirks (not for the web): TBL_CODE NULL after a rate or weight correction of a loose line (back to 001 after a party correction); the reopened bill keeps the time of
  the first save; Wh Sales report prints dates MM/dd/yy; Out Tag list `Day` column; desktop Gst Report opens To = the real date 27/12/2026 while the ribbon shows 26/12/2026.
- Web calendar: F-P6 / F-P7 dates (28-29/12/2026) are after today's real date; the web saved them and only the Gst / Stock report pages warned `Please Check Voucher Date in Entry
  Because Entry Date > Curent Date... Book = Sales And VchNo = 00046....`; the web Account Summary runs to today.
- The lab company's GST number is masked in [`F3-p6-gstr1-desk.png`](../evidence/final/F3-p6-gstr1-desk.png) and [`F3-p6-b-view-desk.png`](../evidence/final/F3-p6-b-view-desk.png).
- The web year selector now lists `2024-2025` next to `2026-2027` on tenant default (seen in the page text of the Gst Report run); not created by me, not opened.

### Data created

Desktop (Next23): RATE_MAST 27/12, 28/12, 29/12/2023; Wh Sales **034/00008** (ORG00035 + loose F1GLD 4 g + stone, receive 999 3 g, rate cut 2 g x 6,300); Fine Jv **078/00007** (gold),
**078/00008** (silver); Bank Received **005/00007** (12,800), **005/00008** (2,000); Contra **017/00009**, **017/00010**, **017/00011**; Sales **026/00037** (saved with F1 WHOLESALER
ONE / 5,900 / 1 g, corrected to F1 CUSTOMER ONE / 5,842 / 1.2 g), **026/00038** (deleted once and entered again); Credit Note **346/00012** (return of 00037); Cash Received
**001/00009**; Cash Payment **002/00007**; Bank Payment **010/00009**. Opened and cancelled: Credit Note 00013 (sold tag typed), deletes answered No / refused (026/00037,
041/00014, 020/00014, 018/00009). Tag ORG00035 sold (Wh Sales). F1GLD loose stock now -3 pcs / 1.400 g (both).
Web (tenant default, 01): RATE_MAST 27/12, 28/12, 29/12/2026 (27/12 = today), 26/12/2026 re-saved by F1USER (same figures); Wh Sales **WHS/00022**; Fine Jv **FJV/00009**,
**FJV/00010**; Bank Received **BKR/00009** (remark added by Update), **BKR/00010**; Contra **CON/00011**, **CON/00012**, **CON/00013**; Sales **SL/00046** (corrected three times),
**SL/00047** (deleted once and entered again); Credit Note **346/00004**; Receipt **RCT/00016**; Payment **PAY/00007**; Bank Payment **BKP/00013**; SL/00038 (F1's B322 bill) re-saved
unchanged by F1USER; Data Refresh preview + family checks (history rows, no Apply). Deleted: my accidental WHS/00022 (P5 steps). Tag ORG100069 sold.

### Coverage

Through both screens: Daily Rate x3 (+ F1USER old date on the web); Wh Sales (party help, tag pick, loose row, stone detail, receive row, rate-cut boxes, settlement Enter path,
narration, save, Print Menu + View, reopen by the ledger drill); Fine Jv gold (3 rows, merge on reopen) and silver; Bank Received x2; Contra x3 incl. the unequal refusal; Sales
(out-of-year refusal, wrong rate / party / weight corrected after saving with rows after each, delete + re-entry); Credit Note (bill import, sold tag without bill, desktop View,
web print); delete refusals / questions of Sales with return, Purchase with used tag, Sales Order used in a sale, Approval with return; Cash Received, Cash Payment, Bank Payment;
reports after the days: Ledger (list, detail in money and fine, drill and back, desktop print, web PDF), Stock Report (grid each day, desktop print, web PDF), Tag Stock (Stock Tag,
desktop Out Tag, web print), Cash Bank (cash and bank, desktop print, web PDF), Sales Report (+ desktop credit-note and Wh Sales reports), Purchase Rpt, Gstr 1 (desktop preview,
web PDF); web Data Refresh > Account preview and family checks (no Apply); Approval Rtn Esc (U332) and Cash Bank digits (U330) on the web. By SQL: every voucher's rows column by
column (`snaps\*.json`, `xcmp2.py`), day balances, two sides. Not done: desktop login as a User (restart), web receipt print, page 2 of a long print, Gstr 2 / Gstr 3 for these
days, F1 / Ctrl+D matrix per box, desktop Data Refresh and Backup (forbidden), Year Create (forbidden).


## Lane F8

## F8: P8 "New year" - Year Create, Balance TrFr and the first day of 2027-28, web only, on an isolated copy (Win(2), 27 Dec 2026)

Final practical run, day P8 (`orchestration/PRACTICAL-TEST.md` section 3). Build: main **000aaaccf**. Web only, by the rule: Year Create and
Balance TrFr are never run on the lab desktop (D6) and never on the lab web database (55470, tenant `default`).

### Progress
- Start: lab 4000 (pid 22996), 4001 (pid 8496), 55470 (pid 22336) running; free RAM ~2.2 GB. Ports 4070/4071/55487 free.
- Build: worktree `C:\Users\DELL\wt\win2-f8` detached at **000aaaccf**; `pnpm install` 53 s; API `turbo build` 16 s. Web: the lab build's
  `.next` (`wt\lab-build`, same commit 000aaaccf, BUILD_ID `LXGBPRD4UVO2w1-R0BgvA`) copied without its cache into `win2-f8\web\apps\web\.next`,
  the rewrite origin changed from 127.0.0.1:4000 to 127.0.0.1:4070 in `routes-manifest.json` / `required-server-files.json` (X1's method;
  saves a 2 GB `next build` on this 8 GB laptop while lane F1 runs). Lab build not touched.
- Copy: PG16 cluster `lanes\F8\pg` on 127.0.0.1:55487 (initdb scram, own random passwords, not printed);
  `prisma migrate deploy` (83 migrations = lab's 83), `rls.sql`, `setup_roles.sql`; `lanes\F8\f8db.cjs copy` (B3's script, port/paths
  changed): one `REPEATABLE READ READ ONLY` snapshot on 55470, **179 tables, 7,033 rows, 85 sequences**. `verify.cjs`: 179 tables, **0 differ**
  (`lanes\F8\verify-initial.txt`).
- Copy API `start-api.sh` (PORT 4070, tenant default, SEED_DEMO=0, aborts unless DATABASE_URL is 55487) pid 20004; copy web `start-web.sh`
  (`next start -p 4071`) pid 5304. Both answer (`/health 200`, `/login 200`).

- Proof the web drove the copy: after the run the copy holds YEAR_MAST 2027-2028, 63 AC_DATA rows of 2027-28 and RCT/00004 = 12,000; the lab 55470 (read-only check) holds 0 / 0 and RCT/00004 = 10,000. Sessions: copy auth_session 193 rows.
- Driver: `lanes\F8\f8web.mjs` (login, one Chromium 1366x768, closed after each run; MSYS path conversion off) and `lanes\F8\f8run.mjs` (steps `reports`, `yearcreate`, `yearfix`, `baltr`, `sale`, `receipt`, `balance`, `editrct`, `ledger`, `partyop`, `refresh`). Read-only state of the copy: `state.cjs` (`state-*.json`), whole-database snapshots `snap.cjs` / `sdiff.cjs`, compares `compare.cjs`, `opcmp.cjs`. Report data = the JSON each report screen itself received (`cap-*.json`).

### URGENT
None. No money or data was lost by Year Create or Balance TrFr on the copy. Nearest to it: F8-01 (a new year saved with the old year's dates if only the code is typed, desktop does the same) and F8-02 (two different balances for one party in the new year after an old-year voucher is edited, until Ac Balence is pressed again).

### Results-sheet lines (PRACTICAL-TEST.md section 4)

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Company | Year Create | the new year opens; numbers restart; the old year stays readable | web only | PASS 000aaaccf (2027-2028 created, `New Year are Created...Now ReOpen Sofware...`, Switch to 2027-2028; first sale and receipt of 2027-28 are SL/00001 and RCT/00001; 2026-27 reports still read); DIFF F8-01 000aaaccf (typing only the code keeps the open year's dates 01/04/2026-31/03/2027: SAME as desktop by source, YCR-005, data risk) | PASS 000aaaccf (existing year re-saved with new dates: `Year Is Already Exist...Now ReOpen Sofware...`, U160) | P8 (copy) |
| Company | Balance TrFr | party money and fine, items, tags and orders open the new year | web only | PASS 000aaaccf (41 of 41 balance-sheet accounts carried = old closing in money, gold and silver; SALES / PURCHASE and every income and expense account 0; items 7 rows; tags 33, open orders 6, approvals 8, bills 20 open in 2027-28; run twice = same rows); DIFF F8-02, F8-03, F8-04 000aaaccf | PASS 000aaaccf (re-run of Ac Balence after an old-year edit moves the opening; Data Refresh > Account > Party Opening 41 match in 2027-28) | P8 (copy) |

### What was run (copy web, operator path)

1. **Before** (session 2026-2027): Ledger Report Account Summary (54 accounts) and Opning Balance; Stock Report Item (gold); Tag Stock (33 tags, gross 137.250, net 131.400, fine 130.933); Order Report (14 orders); Approval Rpt Approval Panding (8 tags, 47.250 g); HuId Stock Tag (33). Shots [`F8-before-ledger-summary-web.png`](../evidence/final/F8-before-ledger-summary-web.png), [`F8-before-ledger-opning-web.png`](../evidence/final/F8-before-ledger-opning-web.png), [`F8-before-stock-report-web.png`](../evidence/final/F8-before-stock-report-web.png), [`F8-before-tag-stock-web.png`](../evidence/final/F8-before-tag-stock-web.png), [`F8-before-order-report-web.png`](../evidence/final/F8-before-order-report-web.png), [`F8-before-approval-report-web.png`](../evidence/final/F8-before-approval-report-web.png), [`F8-before-huid-web.png`](../evidence/final/F8-before-huid-web.png). Balance TrFr with no later year: `There Are Not Found New Year Please Creat New Year And Try....`, Transfer Year empty, buttons live, focus on Ac Balence ([`F8-noyear-baltr-open-web.png`](../evidence/final/F8-noyear-baltr-open-web.png)).
2. **Year Create** (Company > Year Create, keyboard): the form opened with `2026-2027`, 01/04/2026, 31/03/2027 (the year that contains today, which exists, so its stored dates), focus on the code ([`F8-yearcreate-open-web.png`](../evidence/final/F8-yearcreate-open-web.png)). Typed `2027-2028`, Enter, Enter, Enter, Enter on Create Year: **`New Year are Created...Now ReOpen Sofware...`** and `Switch to 2027-2028` in 2.5 s ([`F8-yearcreate-done-web.png`](../evidence/final/F8-yearcreate-done-web.png)). Written: YEAR_MAST `01 | 2027-2028 | OP 2026-04-01 | CL 2027-03-31 | YEAR_MONTH 04 | OLD_METHOD Y | admin` and nothing else (whole-database diff: YEAR_MAST 2 -> 3, audit_log +3, auth_session +2). The dates are the old year's (F8-01). Corrected through the screen: code `2027-2028`, Enter, `01042027` Enter, `31032028` Enter, Create Year: **`Year Is Already Exist...Now ReOpen Sofware...`**, row now 01/04/2027-31/03/2028 ([`F8-yearfix-filled-web.png`](../evidence/final/F8-yearfix-filled-web.png), [`F8-yearfix-done-web.png`](../evidence/final/F8-yearfix-done-web.png)).
3. **New year before any carry** (session 2027-2028, reports at 01/04/2027, `cap-nocarry.json`): Ledger Opning Balance already shows the 41 balance-sheet accounts at their old closing and every income/expense account absent (the ledger reads the earlier years of a balance-sheet account, `accountLedgerShared.ts:362-376`); Tag Stock, HuId and Approval already show the 33 / 33 / 8 carried rows; Order Report 6 open orders; Stock Report opening = tags only (33 pcs, 136.400 net), loose stock missing until Item Stock is pressed.
4. **Balance TrFr** (session 2026-2027, Transfer Year `2027-2028`, [`F8-bt1-baltr-open-web.png`](../evidence/final/F8-bt1-baltr-open-web.png)), each button pressed, the YesNo box `Are You Sure To Data Transfer to Next Year ?` answered Yes where the screen asks it (`baltr-bt1.json`; shots [`F8-bt1-baltr-ac-balence-web.png`](../evidence/final/F8-bt1-baltr-ac-balence-web.png), [`F8-bt1-baltr-item-stock-web.png`](../evidence/final/F8-bt1-baltr-item-stock-web.png), [`F8-bt1-baltr-tag-stock-web.png`](../evidence/final/F8-bt1-baltr-tag-stock-web.png), [`F8-bt1-baltr-sales-order-web.png`](../evidence/final/F8-bt1-baltr-sales-order-web.png), [`F8-bt1-baltr-approval-web.png`](../evidence/final/F8-bt1-baltr-approval-web.png), [`F8-bt1-baltr-bill-os-trfr-web.png`](../evidence/final/F8-bt1-baltr-bill-os-trfr-web.png), [`F8-bt1-baltr-bill-orna-isu-web.png`](../evidence/final/F8-bt1-baltr-bill-orna-isu-web.png), [`F8-bt1-baltr-item-lot-trfr-web.png`](../evidence/final/F8-bt1-baltr-item-lot-trfr-web.png)):

| Button | Question | Message | Writes (copy) | Count returned | Time |
|---|---|---|---|---|---|
| Ac Balence | yes | `Process Are Complete....` | OP_DATA 2027-28: 41 rows (book 000, VCH_NO 00000, DATA_TRFR Y); AC_DATA 2027-28: 58 legs, book 000, VCH_TYPE ACOP, BOOK_NAME `BAL TRFR`, dated 31/03/2027 | rows 41 | 0.9 s |
| Item Stock | yes | `Process Are Complete....` | ITM_OPBL 2027-28: 7 rows, CARRIED_FROM 2026-2027 (999, C8GLD, ORG, P1GLD, OG, Q4Q4G gold; ORS silver) | rows 7 | 0.9 s |
| Tag Stock | yes | `Process Are Complete....` | nothing (implicit) | open 33 | 0.9 s |
| Sales Order | yes | `Process Are Complete....` | nothing (implicit) | open 6 | 0.9 s |
| Approval | yes | `Process Are Complete....` | nothing (implicit) | open 8 | 0.9 s |
| Bill Os Trfr | no | `Process Are Complete....` | nothing | open 20 | 0.9 s |
| Bill Orna Isu | no | `Orna Isu Panding` | nothing | open 0 | 0.9 s |
| Item Lot Trfr | no | `Process Are Complete....` | nothing | open 0 | 0.9 s |

   Whole-database diff: AC_DATA 727 -> 785, ITM_OPBL 3 -> 10, OP_DATA 9 -> 50, audit_log +9; the closing year is not written. The screen shows only the message; the counts are in the API answer only (desktop shows only its message too). **Run again (all eight): same rows, only new row_id** (AC_DATA, ITM_OPBL, OP_DATA "row_id only" in the snapshot diff).
5. **New year after the carry** (session 2027-2028, `cap-after1.json`): see the table below; Party Opening (`/txn/ac-opbl`) lists the carried openings ([`F8-new-acopbl-open-web.png`](../evidence/final/F8-new-acopbl-open-web.png)); Stock Report item opening = old closing for 5 of 6 gold items (ORG differs, F8-03); Tag Stock 33 = 33 (gross 137.250, net 131.400, fine 130.933); HuId 33 = 33; Approval 8 = 8 (47.250 g); Order Report 6 open orders (SOR 00002, 00005, 00007, 00008, 00009, 00012), the 8 delivered/cancelled orders of 2026-27 are not listed ([`F8-after1-ledger-opning-web.png`](../evidence/final/F8-after1-ledger-opning-web.png), [`F8-after1-stock-report-web.png`](../evidence/final/F8-after1-stock-report-web.png), [`F8-after1-tag-stock-web.png`](../evidence/final/F8-after1-tag-stock-web.png), [`F8-after1-huid-web.png`](../evidence/final/F8-after1-huid-web.png), [`F8-after1-approval-report-web.png`](../evidence/final/F8-after1-approval-report-web.png), [`F8-after1-order-report-web.png`](../evidence/final/F8-after1-order-report-web.png)). Data Refresh > Account > Party Opening > Check vouchers in 2027-28: `41 match, 0 differs` ([`F8-ny-refresh-check-web.png`](../evidence/final/F8-ny-refresh-check-web.png)).
6. **First day of 2027-28** (01/04/2027): Sales book SL, party 100203 C1 RAMESH, tag ORG100017 (5.000 g), rate typed 6000 (no daily rate on that date), making 100/g: Net 30,500, GST 915, **Total 31,415**, `Saved — Voucher #1` (SL/00001, numbers restart), 2.6 s ([`F8-ny-sale-open-web.png`](../evidence/final/F8-ny-sale-open-web.png), [`F8-ny-sale-ready-web.png`](../evidence/final/F8-ny-sale-ready-web.png), [`F8-ny-sale-saved-web.png`](../evidence/final/F8-ny-sale-saved-web.png)). Cash Received RCT, 100203, 10,000: balance shown `67540.00 : Dr Amt` (carried 36,125 + the sale), `Saved — Voucher #1 · total ₹10,000` ([`F8-ny-receipt-ready-web.png`](../evidence/final/F8-ny-receipt-ready-web.png), [`F8-ny-receipt-saved-web.png`](../evidence/final/F8-ny-receipt-saved-web.png)). Ledger Detail 01/04/2027-31/03/2028 (`ledger-ny.json`): 100203 Op Balance 36,125 Dr, SL 31,415 Dr, RCT 10,000 Cr, closing 57,540 Dr; CASH Op Balance 2,14,579 Dr + 10,000 = 2,24,579 Dr; SALES opening 0, 30,500 Cr ([`F8-ny-ledger-100203-web.png`](../evidence/final/F8-ny-ledger-100203-web.png), [`F8-ny-ledger-CASH-web.png`](../evidence/final/F8-ny-ledger-CASH-web.png), [`F8-ny-ledger-SALES-web.png`](../evidence/final/F8-ny-ledger-SALES-web.png)). Tag Stock 32, HuId 32, Stock Report sales 1 pc / 5.000 (`cap-after2.json`).
7. **Old-year voucher edited after the carry** (session 2026-2027): Cash Received RCT/00004 of 02/12/2026, party 100210 C8 KUMAR, 10,000 -> **12,000**, `Update #00004` (PUT 200) ([`F8-ed-edit-loaded-web.png`](../evidence/final/F8-ed-edit-loaded-web.png), [`F8-ed-edit-ready-web.png`](../evidence/final/F8-ed-edit-ready-web.png)). Measured in 2027-28 before and after, then after pressing Ac Balence again (table "Old-voucher edit" below).

### Carried balances: 2026-27 closing vs 2027-28 opening (money / gold fine / silver fine)

Closing = AC_DATA of 2026-27 per account (the sum Ac Balence makes, and the Ledger Account Summary of 27/12/2026 shows the same 54 accounts); Carried = OP_DATA 2027-28 written by Ac Balence; Ledger = Ledger Report > Opning Balance in session 2027-28 (`cap-after1.json`). mg = AC_MAIN_GR (< 3 = balance sheet, carried; 3-6 = trading, P&L, start at 0).

| Account | Name | mg | Closing 2026-27 | Carried (OP_DATA 2027-28) | Ledger opening 2027-28 | As expected |
|---|---|---|---|---|---|---|
| 00050 | CASH PURCHASE A/C | 1 | 0 / 0 / 0 | not carried | 0 / 0 / 0 | yes |
| 100202 | C3 SURESH | 1 | 6,570.00 Dr / 17.875 Cr / 0 | 6,570.00 Dr / 17.875 Cr / 0 | 6,570.00 Dr / 17.875 Cr / 0 | yes |
| 100236 | P1 SONI SUPPLIERS | 1 | 12,388.00 Cr / 0.500 Cr / 1.000 Cr | 12,388.00 Cr / 0.500 Cr / 1.000 Cr | 12,388.00 Cr / 0.500 Cr / 1.000 Cr | yes |
| GST | GST OUTPUT (PAYABLE) | 1 | 34,987.00 Cr / 0 / 0 | 34,987.00 Cr / 0 / 0 | 34,987.00 Cr / 0 / 0 | yes |
| GSTINPUT | GST INPUT CREDIT | 1 | 1,23,792.66 Dr / 0 / 0 | 1,23,792.66 Dr / 0 / 0 | 1,23,792.66 Dr / 0 / 0 | yes |
| 100201 | C3 RAMESH | 2 | 7,785.00 Cr / 17.875 Dr / 0 | 7,785.00 Cr / 17.875 Dr / 0 | 7,785.00 Cr / 17.875 Dr / 0 | yes |
| 100203 | C1 RAMESH | 2 | 36,125.00 Dr / 0 / 0 | 36,125.00 Dr / 0 / 0 | 36,125.00 Dr / 0 / 0 | yes |
| 100204 | C1 PUNE | 2 | 0 / 0 / 0 | not carried | 0 / 0 / 0 | yes |
| 100205 | C5 RAMESH | 2 | 500.00 Cr / 8.797 Cr / 0 | 500.00 Cr / 8.797 Cr / 0 | 500.00 Cr / 8.797 Cr / 0 | yes |
| 100206 | C2 MEHTA | 2 | 16,11,971.00 Cr / 0 / 0 | 16,11,971.00 Cr / 0 / 0 | 16,11,971.00 Cr / 0 / 0 | yes |
| 100207 | C2 PUNE | 2 | 3,62,212.89 Cr / 0 / 0 | 3,62,212.89 Cr / 0 / 0 | 3,62,212.89 Cr / 0 / 0 | yes |
| 100209 | C5 LITE ONE | 2 | 1,000.00 Cr / 0 / 0 | 1,000.00 Cr / 0 / 0 | 1,000.00 Cr / 0 / 0 | yes |
| 100210 | C8 KUMAR | 2 | 76,435.00 Cr / 2.500 Dr / 0 | 76,435.00 Cr / 2.500 Dr / 0 | 76,435.00 Cr / 2.500 Dr / 0 | yes |
| 100211 | C8 SHAH | 2 | 5,18,660.00 Cr / 2.500 Cr / 0 | 5,18,660.00 Cr / 2.500 Cr / 0 | 5,18,660.00 Cr / 2.500 Cr / 0 | yes |
| 100212 | C5F PARTY | 2 | 500.00 Cr / 8.797 Cr / 0 | 500.00 Cr / 8.797 Cr / 0 | 500.00 Cr / 8.797 Cr / 0 | yes |
| 100213 | V1 RAMESH | 2 | 76,337.00 Cr / 0 / 0 | 76,337.00 Cr / 0 / 0 | 76,337.00 Cr / 0 / 0 | yes |
| 100214 | V3 RAMESH | 2 | 0 / 5.500 Dr / 0 | 0 / 5.500 Dr / 0 | 0 / 5.500 Dr / 0 | yes |
| 100215 | V3 SURESH | 2 | 0 / 5.500 Cr / 0 | 0 / 5.500 Cr / 0 | 0 / 5.500 Cr / 0 | yes |
| 100216 | V6 RAMESH | 2 | 48,681.00 Cr / 0 / 0 | 48,681.00 Cr / 0 / 0 | 48,681.00 Cr / 0 / 0 | yes |
| 100217 | V9 RAMESH | 2 | 30,466.00 Dr / 0 / 0 | 30,466.00 Dr / 0 / 0 | 30,466.00 Dr / 0 / 0 | yes |
| 100218 | V10 RAMESH | 2 | 1,32,100.00 Cr / 0 / 0 | 1,32,100.00 Cr / 0 / 0 | 1,32,100.00 Cr / 0 / 0 | yes |
| 100219 | Q2 RAMESH | 2 | 1,26,622.00 Cr / 0 / 0 | 1,26,622.00 Cr / 0 / 0 | 1,26,622.00 Cr / 0 / 0 | yes |
| 100220 | Q1 RAMESH | 2 | 15,000.00 Cr / 0 / 0 | 15,000.00 Cr / 0 / 0 | 15,000.00 Cr / 0 / 0 | yes |
| 100221 | Q4 SURESH | 2 | 500.00 Cr / 8.797 Cr / 0 | 500.00 Cr / 8.797 Cr / 0 | 500.00 Cr / 8.797 Cr / 0 | yes |
| 100222 | V11 RAMESH | 2 | 1,26,575.00 Cr / 0 / 0 | 1,26,575.00 Cr / 0 / 0 | 1,26,575.00 Cr / 0 / 0 | yes |
| 100223 | V12 RAMESH | 2 | 1,50,000.00 Dr / 9.600 Dr / 0 | 1,50,000.00 Dr / 9.600 Dr / 0 | 1,50,000.00 Dr / 9.600 Dr / 0 | yes |
| 100224 | W1 KAPADIA | 2 | 1,17,769.00 Cr / 0 / 0 | 1,17,769.00 Cr / 0 / 0 | 1,17,769.00 Cr / 0 / 0 | yes |
| 100225 | W2 SONI | 2 | 729.00 Dr / 3.200 Dr / 0 | 729.00 Dr / 3.200 Dr / 0 | 729.00 Dr / 3.200 Dr / 0 | yes |
| 100226 | V13 RAMESH | 2 | 60,000.00 Dr / 0 / 0 | 60,000.00 Dr / 0 / 0 | 60,000.00 Dr / 0 / 0 | yes |
| 100227 | V14 RAMESH | 2 | 56,850.00 Dr / 0 / 0 | 56,850.00 Dr / 0 / 0 | 56,850.00 Dr / 0 / 0 | yes |
| 100228 | V15 RAMESH | 2 | 13,184.00 Dr / 0.122 Dr / 0 | 13,184.00 Dr / 0.122 Dr / 0 | 13,184.00 Dr / 0.122 Dr / 0 | yes |
| 100229 | V16 RAMESH | 2 | 36,480.00 Dr / 0 / 0 | 36,480.00 Dr / 0 / 0 | 36,480.00 Dr / 0 / 0 | yes |
| 100230 | V16 SURESH | 2 | 500.00 Dr / 0 / 0 | 500.00 Dr / 0 / 0 | 500.00 Dr / 0 / 0 | yes |
| 100231 | V17 RAMESH | 2 | 1,700.00 Dr / 5.000 Dr / 0 | 1,700.00 Dr / 5.000 Dr / 0 | 1,700.00 Dr / 5.000 Dr / 0 | yes |
| 100232 | V18 RAMESH | 2 | 7,376.00 Dr / 0 / 0 | 7,376.00 Dr / 0 / 0 | 7,376.00 Dr / 0 / 0 | yes |
| 100233 | V19 RAMESH | 2 | 38,437.00 Cr / 9.160 Cr / 0 | 38,437.00 Cr / 9.160 Cr / 0 | 38,437.00 Cr / 9.160 Cr / 0 | yes |
| 100234 | V19 SURESH | 2 | 1,000.00 Dr / 0 / 0 | 1,000.00 Dr / 0 / 0 | 1,000.00 Dr / 0 / 0 | yes |
| 100235 | P1 RAMESH | 2 | 38,799.80 Dr / 5.250 Dr / 0 | 38,799.80 Dr / 5.250 Dr / 0 | 38,799.80 Dr / 5.250 Dr / 0 | yes |
| 100237 | P1 WHOLESALE TRADERS | 2 | 7,000.00 Cr / 28.571 Dr / 1.000 Dr | 7,000.00 Cr / 28.571 Dr / 1.000 Dr | 7,000.00 Cr / 28.571 Dr / 1.000 Dr | yes |
| 100238 | P1 SHREE MAHALAXMI JEW | 2 | 69,374.00 Dr / 0 / 0 | 69,374.00 Dr / 0 / 0 | 69,374.00 Dr / 0 / 0 | yes |
| BANK | BANK A/C | 2 | 15,000.00 Cr / 0 / 0 | 15,000.00 Cr / 0 / 0 | 15,000.00 Cr / 0 / 0 | yes |
| CARD | CARD A/C | 2 | 44,720.00 Dr / 0 / 0 | 44,720.00 Dr / 0 / 0 | 44,720.00 Dr / 0 / 0 | yes |
| CASH | CASH ON HAND | 2 | 2,14,579.00 Dr / 0 / 0 | 2,14,579.00 Dr / 0 / 0 | 2,14,579.00 Dr / 0 / 0 | yes |
| WALKIN | WALK-IN CUSTOMER | 2 | 0 / 0 / 0 | not carried | 0 / 0 / 0 | yes |
| SALES | SALES A/C | 3 | 15,25,577.00 Cr / 0 / 0 | not carried | - | yes |
| SLVSALE | SALES SILVER A/C | 3 | 3,276.00 Cr / 0 / 0 | not carried | - | yes |
| OLDGOLD | OLD GOLD EXCHANGE | 4 | 29,720.00 Dr / 0 / 0 | not carried | - | yes |
| PURCHASE | PURCHASE A/C | 4 | 39,41,706.00 Dr / 0 / 0 | not carried | - | yes |
| LBRINC | LABOUR INCOME A/C | 5 | 5,550.00 Cr / 0 / 0 | not carried | - | yes |
| BANKCHRG | BANK CHARGES A/C | 6 | 170.00 Dr / 0 / 0 | not carried | - | yes |
| DISCOUNT | DISCOUNT A/C | 6 | 2,239.00 Dr / 0 / 0 | not carried | - | yes |
| FINEKSR | FINE KASAR A/C | 6 | 0 / 2.000 Dr / 0 | not carried | - | yes |
| HMEXP | HALLMARK EXP A/C | 6 | 200.00 Dr / 0 / 0 | not carried | - | yes |
| KASAR | KASAR / WRITE-OFF | 6 | 680.00 Cr / 0 / 0 | not carried | - | yes |
| OTHCHRG | OTHER CHARGES A/C | 6 | 2,500.00 Cr / 0 / 0 | not carried | - | yes |
| ROUNDOFF | ROUND OFF | 6 | 804.00 Dr / 0 / 0 | not carried | - | yes |
| CARD A/C | (no master; B228 leg of SL/00007) | - | 12,960.00 Dr / 0 / 0 | not carried | - | **lost (F8-04)** |

Result: 41 of 41 balance-sheet accounts with a balance carried exactly (money, gold, silver), including CASH 2,14,579 Dr, BANK 15,000 Cr, CARD 44,720 Dr, GST 34,987 Cr, GSTINPUT 1,23,792.66 Dr; three zero-balance accounts not carried (00050, 100204, WALKIN: listed with 0 by Opning Balance, as the desktop query has no HAVING); SALES, SLVSALE, PURCHASE, OLDGOLD, LBRINC and the six expense accounts start 2027-28 at 0. The one loss is the 12,960 Dr posted under the code `CARD A/C`, which has no account master (F8-04).

Stock (gold, net, Stock Report Item, 2026-27 closing at 27/12/2026 vs 2027-28 opening at 01/04/2027): 999 1 / -126.000 = 1 / -126.000; C8GLD 0 / 95.000 = 0 / 95.000; OG 5 / 54.000 = 5 / 54.000; P1GLD -1 / -0.500 = -1 / -0.500; Q4Q4G 2 / 22.500 = 2 / 22.500; **ORG -3 / -22.250 -> -3 / -17.350** (F8-03); total 4 / 22.750 -> 4 / 27.650. (Negative loose figures are lab data from earlier lanes; the carry keeps them, as the desktop's `ClWtGr+ClWt+ClPcs <> 0` rule does, `BtmSchm.cs:2921-3002`.) Silver ORS carried -2 / -45.500.

### Old-voucher edit (Mac question 13 on the web)

RCT/00004 (2026-27, C8 KUMAR) 10,000 -> 12,000, after Balance TrFr:

| What (in session 2027-28) | Before the edit | After the edit, before Ac Balence again | After Ac Balence again |
|---|---|---|---|
| Ledger Report > Ledger Detail 100210, opening | 76,435.00 Cr | **78,435.00 Cr** (moves at once) | 78,435.00 Cr |
| Cash Received screen balance of 100210 on 01/04/2027 | 76,435.00 Cr | **76,435.00 Cr** (does not move) | 78,435.00 Cr |
| OP_DATA 2027-28 / Party Opening of 100210 | 76,435 C | 76,435 C | 78,435 C |
| Ledger Detail CASH, opening | 2,14,579 Dr | **2,16,579 Dr** | 2,16,579 Dr |
| Cash Received screen balance of CASH (incl. RCT/00001 of 2027-28) | 2,24,579 Dr | **2,24,579 Dr** | 2,26,579 Dr |
| 100203 (not edited), new-year vouchers | 57,540 Dr | 57,540 Dr | 57,540 Dr (new-year rows untouched) |

Shots: [`F8-m0-balance-100210-web.png`](../evidence/final/F8-m0-balance-100210-web.png), [`F8-m1-balance-100210-web.png`](../evidence/final/F8-m1-balance-100210-web.png), [`F8-m1-ledger-100210-web.png`](../evidence/final/F8-m1-ledger-100210-web.png), [`F8-m1-balance-CASH-web.png`](../evidence/final/F8-m1-balance-CASH-web.png), [`F8-m1-ledger-CASH-web.png`](../evidence/final/F8-m1-ledger-CASH-web.png), [`F8-m2-balance-100210-web.png`](../evidence/final/F8-m2-balance-100210-web.png), [`F8-m2-ledger-100210-web.png`](../evidence/final/F8-m2-ledger-100210-web.png), [`F8-bt2-baltr-ac-balence-web.png`](../evidence/final/F8-bt2-baltr-ac-balence-web.png). Answer: on the web the **Ledger Report** shows the change at once; the **voucher screens' balance, Party Opening and OP_DATA** show it only after Ac Balence is pressed again. Re-running Ac Balence replaced the 41 rows (no doubling, 58 legs) and left the 2027-28 vouchers alone. No message on the old-year save says that the next year was already carried. Data Refresh > Account > Party Opening still says `41 match` in the stale state (the legs agree with OP_DATA), so nothing on the web points at the stale opening (F8-02).

Desktop by source (not run, D6): the new year is its own database, cut to the new year's rows (`MS_YEAR.cs:1313-1388`, `DeleteOldYear_Data` `:1403-1501`), so every new-year reader (Ledger and voucher balance alike, `DC_Main.cs:1463-1486` MsAcBal over the year's AC_DATA) keeps the old opening until Ac Balence is pressed again **and** the AC_DATA opening rows are re-posted: Ac Balence writes only OP_DATA (`BtmSchm.cs:2724-2757`, `Rtl_AcOpbl` `:2759-2811`, deletes every OP_DATA row of the location first, `:2764`); the AC_DATA `ACOP` rows come from `Ac_Ledr.AcOp_Ledr` (`Ac_Ledr.cs:9-28`), which only Data Refresh > Account (`MS_UPDATE.cs:2452`), Party Opening save (`TR_AC_OPBL.cs:2776`) and Party master save (`MS_ACCT.cs:7890`) call. So on the desktop the new year is consistently stale; on the web it is stale in some screens and current in others.

Mac question 11 on the web: party carried balance = closing (41/41), SALES = 0 (and every account with AC_MAIN_GR >= 3). Question 12 on the web: the AC_DATA book-000 rows exist in 2027-28 **at once** after Ac Balence (58 legs `BAL TRFR`, VCH_TYPE ACOP, dated 31/03/2027, `balanceTransfer.ts:230-330`, legs at `:324`), where the desktop writes them only on Data Refresh > Account / Party Opening save; the web's Data Refresh check finds all 41 matching and changes nothing.

### Findings

#### F8-01 [B] Year Create — typing only the new code saves the new year with the open year's dates (01/04/2026-31/03/2027 for 2027-2028)
- Severity: medium (a new year whose dates overlap another year: carry legs and the item/tag opening would be dated 31/03/2026, vouchers of 2026-27 dates would be accepted in "2027-28"; fixable only by re-saving the year)
- Scenario (exact): copy of the lab, session 2026-2027, today 27/12/2026. Company > Year Create: the form opens with `2026-2027`, 01/04/2026, 31/03/2027 and the focus on the code. Select all, type `2027-2028`, Enter, Enter, Enter, Enter (Create Year).
- Desktop (expected, source, not run): the same. `BtnCancel_Click` fills the year that contains today and its dates (`MS_YEAR.cs:993-1055`, Dec 2026 -> 2026-2027, 01/04/2026, 31/03/2027) and `DISPLAY_DATA` (`:899-915`) shows the stored dates of that existing year; `tYearCode_KeyDown` (`:1079-1088`) runs `DISPLAY_DATA` for the new code, which finds no row and leaves the dates; `BtnSave_Click` (`:1140-1201`) checks only the code and the Edit right, never the dates. Recorded on the web as SAME (`docs/parity/functions/year-create.md` YCR-005, `desktop-adaptations.md` "Year Create dates").
- Web (actual): `New Year are Created...Now ReOpen Sofware...`, YEAR_MAST `2027-2028 | 2026-04-01 | 2027-03-31 | 04 | Y | admin`; the screen's own line says `Opens 01/04/2026, closes 31/03/2027` under the code 2027-2028 and the year list shows the two years with the same dates ([`F8-yearcreate-filled-web.png`](../evidence/final/F8-yearcreate-filled-web.png), [`F8-yearcreate-done-web.png`](../evidence/final/F8-yearcreate-done-web.png)). No warning. `masters/year.ts:111-200` (`createYear`, insert at `:177`) and `year-create/page.tsx:106-112` (`showStored`). The header comment at `page.tsx:22-24` still says the dates "follow a typed year code until a date is typed", which the code no longer does (stale comment).
- Evidence: [`F8-yearcreate-open-web.png`](../evidence/final/F8-yearcreate-open-web.png), [`F8-yearcreate-filled-web.png`](../evidence/final/F8-yearcreate-filled-web.png), [`F8-yearcreate-done-web.png`](../evidence/final/F8-yearcreate-done-web.png), [`F8-yearfix-filled-web.png`](../evidence/final/F8-yearfix-filled-web.png), [`F8-yearfix-done-web.png`](../evidence/final/F8-yearfix-done-web.png); `state-yc1.json` (YEAR_MAST after), `state-yc2.json` (after the fix).
- Edition check: Year Create is Lite (C6, U124); the branch is the normal one (ALTER_YEAR not 'Y', company not UAE).
- Needed: keep the desktop's opening values, but refuse (or ask before) a save whose dates overlap another year of the company or whose dates do not match the typed code (2027-2028 -> 01/04/2027-31/03/2028), with a plain message naming the overlapping year. Why: one Enter too many on 1 April-to-March makes a year that breaks every later carry and the year boundary of every voucher; the desktop's file-per-year hides this, the one-database web does not.
- Fix hint: `apps/api/src/modules/masters/year.ts` `createYear` (overlap check under the advisory lock); `year-create/page.tsx` message; correct the header comment.
- How to verify: session 2026-27 in December, type only `2027-2028` and Create: refused with the message, no YEAR_MAST row; with 01/04/2027-31/03/2028 typed: created.
- Plan check: YCR-005 / U124 / U160 cover the defaults and the existing-year save, not overlapping dates. Proposed row: `B-new (medium, Win(2) F8-01) | Year Create saves a new code with the open year's dates when only the code is typed (2027-2028 = 01/04/2026-31/03/2027, same as 2026-2027); desktop does the same (MS_YEAR.cs:993-1055, :1079-1088, :1140-1201, YCR-005 SAME) but one database makes it a data risk: refuse or ask for dates that overlap another year or do not match the code; fix the stale header comment in year-create/page.tsx:22-24`.

#### F8-02 [B] New year after an old-year voucher is edited — the Ledger Report shows the new opening at once, the voucher screens and Party Opening keep the carried one until Ac Balence is pressed again
- Severity: medium (the same party shows 78,435 Cr in the Ledger and 76,435 Cr on the Cash Received screen on the same day; a receipt keyed against the screen balance is short by the edit)
- Scenario (exact): copy, after Year Create 2027-2028 and Balance TrFr (all buttons). Session 2026-2027: Cash Received RCT/00004 (02/12/2026, 100210 C8 KUMAR) opened from its link, Line 1 amount 10,000 -> 12,000, `Update #00004`. Session 2027-2028: Ledger Report > Ledger Detail 100210 01/04/2027-31/03/2028 > Run; Cash Received, date 01/04/2027, Line 1 party 100210, Enter, Enter (balance shown beside Amt). Same for CASH. Then session 2026-2027 Balance TrFr > Ac Balence > Yes, and measure again.
- Desktop (expected, source): every new-year reader reads the new year's own database, so all of them keep 76,435 Cr until Ac Balence and the AC_DATA re-post (Data Refresh > Account) are run; see the section above (`BtmSchm.cs:2724-2811`, `Ac_Ledr.cs:9-28`, `MS_UPDATE.cs:2452`, `MS_YEAR.cs:1403-1501`, `DC_Main.cs:1463-1486`).
- Web (actual): Ledger 78,435 Cr / CASH 2,16,579 Dr at once (cross-year reader that leaves out the carried legs, `apps/api/src/modules/reports/accountLedgerShared.ts:362-376`); Cash Received balance 76,435 Cr / CASH 2,24,579 Dr (year-scoped reader that adds the carried `BAL TRFR` legs, `apps/api/src/modules/finance/acBalance.ts:82`); OP_DATA / Party Opening 76,435 C. After Ac Balence again all show 78,435 Cr / 2,26,579 Dr. No message on the old-year save; Data Refresh > Account > Party Opening reports `41 match` while stale.
- Evidence: [`F8-m0-balance-100210-web.png`](../evidence/final/F8-m0-balance-100210-web.png), [`F8-m1-balance-100210-web.png`](../evidence/final/F8-m1-balance-100210-web.png), [`F8-m1-ledger-100210-web.png`](../evidence/final/F8-m1-ledger-100210-web.png), [`F8-m1-balance-CASH-web.png`](../evidence/final/F8-m1-balance-CASH-web.png), [`F8-m1-ledger-CASH-web.png`](../evidence/final/F8-m1-ledger-CASH-web.png), [`F8-m2-balance-100210-web.png`](../evidence/final/F8-m2-balance-100210-web.png), [`F8-m2-ledger-100210-web.png`](../evidence/final/F8-m2-ledger-100210-web.png), [`F8-ed-edit-ready-web.png`](../evidence/final/F8-ed-edit-ready-web.png), [`F8-ny-refresh-check-web.png`](../evidence/final/F8-ny-refresh-check-web.png); `balance-m0.json`, `balance-m1.json`, `balance-m2.json`, `ledger-m1.json`, `ledger-m2.json`; OP_DATA by SQL on the copy.
- Edition check: Ledger Report, Cash Received, Party Opening and Balance TrFr are Lite.
- Needed: one opening per account per day on every screen. Either (a) the readers agree by construction (the voucher-screen balance and Party Opening read the same history-plus-session-year rule as the Ledger, and the carried legs serve only screens that cannot read history), or (b) a save, edit or delete in a year whose next year was already carried marks the carry stale and says so (on the save: `The next year was carried on <date>; press Balance TrFr > Ac Balence again`, and in the new year's Party Opening / Data Refresh check: carried opening differs from the closing), as a minimum. Why: a counter clerk reads the screen balance, the owner reads the Ledger; two figures for one customer after a correction is exactly what a year-end audit must not show.
- Fix hint: `apps/api/src/modules/finance/acBalance.ts` / `partyBalance.ts` vs `reports/accountLedgerShared.ts` (`notCarriedOpening`), `ops/balanceTransfer.ts` (`carryPartiesTx`), Data Refresh party-opening check (compare carried rows with the closed year's closing).
- How to verify: the scenario above: after the edit and before Ac Balence, the Cash Received balance, Party Opening and Ledger opening of 100210 agree (or the save and the Party Opening / refresh check say the carry is stale); after Ac Balence all show 78,435 Cr.
- Plan check: B126 / G41 (new-year readers) and WP-23 (one writer of carried openings) do not cover an edit after the carry. Proposed row: `B-new (medium, Win(2) F8-02) | After Balance TrFr, an edited old-year voucher moves the new-year Ledger opening at once (cross-year reader) but not the voucher-screen balance, Party Opening or OP_DATA (carried legs) until Ac Balence is pressed again: 100210 shows 78,435 Cr in the Ledger and 76,435 Cr on Cash Received; desktop is consistently stale (one database per year). Make the readers agree or flag the stale carry on the old-year save and in the Party Opening / Data Refresh check`.

#### F8-03 [B] Stock Report new-year opening — a carried tag takes the weights of its last '+' stock row, not the tag's own (BAR_DETL) weights; ORG opens 4.900 g above its closing
- Severity: low (lab data only: on the real year R24 all 1,224 tags in stock at 31/03/2025 have last-'+'-row weights equal to BAR_DETL, 0 differ)
- Scenario (exact): copy, Balance TrFr done; Stock Report > Item (gold, net) in 2026-27 (01/04/2026-27/12/2026) and in 2027-28 (01/04/2027-01/04/2027).
- Desktop (expected, source): Tag Stock copies the tags in stock as new BAR_DETL rows of book 000 with the **BAR_DETL** figures (`Rtl_BarData`, `BtmSchm.cs:2331-2362`) and posts them as TAGOP stock rows from those (`Tag_Opbl_Stk`, `Ac_Stock.cs:22-29`), so a tag opens at the weights on its tag.
- Web (actual): `carriedStock.ts:135-150` takes, for each tag instance in stock, the columns of its latest '+' MAIN_STOCK row (`last_in`). Tag ORG000001 (Tag Opening TOP/00001): BAR_DETL gross 5.250 / net 0.000; its stock rows TAGOP+ 0.000, TUR- 0.000, TRR+ 0.000, TUR/00003- 5.000, TRR/00002+ 5.000 (a later approval issue and return posted net 5.000). The new year opens it at net 5.000, the old year closes it at 0.000, Tag Stock still shows 0.000. Together with ORG100045 (sold at 4.900 of 5.000, the 0.100 residue stays in the old closing and drops out in the new year, as on the desktop) ORG goes from -3 / -22.250 (closing) to -3 / -17.350 (opening).
- Evidence: [`F8-before-stock-report-web.png`](../evidence/final/F8-before-stock-report-web.png), [`F8-after1-stock-report-web.png`](../evidence/final/F8-after1-stock-report-web.png), [`F8-after1-tag-stock-web.png`](../evidence/final/F8-after1-tag-stock-web.png); `cap-before.json`, `cap-after1.json`; SQL on the copy (MAIN_STOCK and BAR_DETL of ORG000001 / ORG100045); R24 query (read-only) 1,224 / 0 differ.
- Edition check: Stock Report, Tag Stock and Balance TrFr Tag Stock are Lite.
- Needed: the new-year opening of a carried tag uses the tag's BAR_DETL weights (the row Rtl_BarData copies), so Stock Report opening = Tag Stock for tags. Also for the Mac: why approval TUR/00003 / TRR/00002 of 02/12/2026 posted net 5.000 for a tag whose net is 0.000 (lab data from an earlier lane; not analysed here).
- Fix hint: `apps/api/src/modules/shared/carriedStock.ts` tags branch (join BAR_DETL by tag, VCH_SRNO, item for the weights).
- How to verify: on the copy data, Stock Report ORG opening 01/04/2027 = the old closing minus the sold-tag residue (-22.350 net), ORG000001 opening net 0.000.
- Plan check: B125 (new-year Stock Report) and B155 (carried tags in Tag Stock) do not cover the weights. Proposed row: `B-new (low, Win(2) F8-03) | New-year Stock Report opening of a carried tag uses its last '+' MAIN_STOCK row (carriedStock.ts:135-150), desktop uses the tag's BAR_DETL (BtmSchm.cs:2331-2362, Ac_Stock.cs:22-29): ORG000001 opens 5.000 net vs 0.000 on the tag; real R24 0 of 1,224 differ`.

#### F8-04 [B] Balance TrFr — a ledger leg under an account code with no master (B228 data) is not carried and its balance disappears in the new year
- Severity: low (one leg in the lab: 12,960 Dr; B228 now validates new entries; the real year R24 has 0 AC_DATA codes without a master)
- Scenario (exact): copy; Sales SL/00007 of 02/12/2026 (saved before B228) posted its card leg under the typed text `CARD A/C` (the master is `CARD`). Ledger Account Summary 2026-27 lists `CARD A/C` 12,960 Dr; after Balance TrFr, Ledger Opning Balance 2027-28 and OP_DATA have no such row.
- Desktop (expected): the same selection (`Rtl_AcOpbl` joins AC_MAST with `AC_MAIN_GR < '3'`, `BtmSchm.cs:2759-2811`) would skip it, but the desktop never writes such a code: the card account comes from the account help (`TR_SALE.cs:15040-15045`).
- Web (actual): not carried (`balanceTransfer.ts:230-260`, `isPartySql` needs the master); 2027-28 balance-sheet openings are 12,960 short of the 2026-27 closing. Nothing on Balance TrFr or Data Refresh reports it.
- Evidence: `cap-before.json` (row `CARD A/C`), `cap-after1.json`, `state-bt1.json`; [`F8-before-ledger-summary-web.png`](../evidence/final/F8-before-ledger-summary-web.png), [`F8-after1-ledger-opning-web.png`](../evidence/final/F8-after1-ledger-opning-web.png).
- Edition check: Sales card payment and Balance TrFr are Lite.
- Needed: before or during Ac Balence, list AC_DATA account codes of the closing year that have no master (code, voucher, amount) and refuse or warn; a one-off repair of B228-era legs (re-point to the picked master). Why: money must not vanish between 31 March and 1 April.
- Fix hint: `ops/balanceTransfer.ts` `carryPartiesTx` (pre-check), Data Refresh account check.
- How to verify: on the copy data, Ac Balence names `CARD A/C` SL/00007 12,960 and does not complete silently; after re-pointing the leg to CARD, CARD carries 57,680 Dr.
- Plan check: extends B228 (closed: validation of new entries); no row for old legs at year end. Proposed row: `B-new (low, Win(2) F8-04) | Balance TrFr drops AC_DATA legs under codes with no AC_MAST (B228-era SL/00007 'CARD A/C' 12,960 Dr): warn/refuse in Ac Balence and repair old legs; real R24 has none`.

### Observations (no finding)
- Dashboard asks `/api/reports/trial-balance` on every page load and gets 403 in Lite (the card shows a dash): one console error per login on the copy (same build as the lab).
- Balance TrFr shows only `Process Are Complete....` (desktop too); the open counts (tags 33, orders 6, approvals 8, bills 20) are only in the API answer.
- In a year that starts after today, the Ledger Account Summary reads "through today" (desktop `RP_LEDR.cs:6417`, `VCH_DATE <= MsSysDate`), so in 2027-28 on 27/12/2026 it shows the openings only; Ledger Detail with typed dates shows the 2027-28 vouchers.
- The lab copy holds tags with two stock instances (ORG100008, ORG100034 returned by Sales Return while in stock) and items with negative loose stock (999, ORG, P1GLD, ORS): earlier lanes' data; the carry keeps them as the desktop rules do.
- YEAR_MAST of the lab has 2024-2025 and 2026-2027 but no 2025-2026; the Transfer Year is the first later year, as the desktop (`BtmSchm.cs:2085-2105`).

### Real years (R5-R7 and R1)
- The replays never ran Year Create or Balance TrFr (R6, R7 "never on real data"). R25 holds no carried party, item or bill rows: OP_DATA 0, ITM_OPBL 0, AC_DATA only books 034/035 (11 rows), BAR_DETL book 000 two tags dated 26/12/2025 (R1: "nothing carried"); so there is no desktop-carried output to compare row by row.
- Desktop Ac Balence selection on R24 (source SQL of `Rtl_AcOpbl`, read-only): 121 party rows (amounts not published: real data), all DATA_TYPE A; AC_DATA codes without a master: 0 (so F8-04 cannot occur on real data).
- Tags in stock at 31/03/2025 on R24 by the desktop count rule: 1,224; last-'+'-row weights = BAR_DETL weights for all (F8-03 cannot occur on real data). Bill Os / Orna / Lot selections were already matched in R1 (264 bills).

### Coverage
- Year Create: open values, Enter order (code, opening, closing, Create Year), new year message and Switch button, existing year re-save with the Edit right message: PASS; numbers restart (SL/00001, RCT/00001 in 2027-28): PASS; old year readable (reports and voucher edit in 2026-27 after the carry): PASS; dates of a code-only save: F8-01. Print, Cancel, Exit not exercised.
- Balance TrFr: no-year message and live buttons: PASS; all eight buttons, question/message per button: PASS; party carry 41/41 money/gold/silver, P&L accounts 0: PASS; items 7 rows, stock opening = closing except ORG (F8-03); tags 33 / HuId 33 / approvals 8 / open orders 6 shown in the new year (#551): PASS; run twice = same rows: PASS; edit after carry: F8-02; unmastered code: F8-04. Desktop not run (rule; D6).
- New year first day: sale with a carried tag, receipt, ledger of party, CASH, SALES: PASS (rate typed: no daily rate on 01/04/2027, as expected).
- Not covered: delivering a carried order and returning a carried approval in 2027-28; Cash Bank and Gst Report in 2027-28; Party Opening hand-edit of a carried row; Bill Os open-bill list in 2027-28; prints.
- LAB-SETUP check: F8-03 rests on lab data (approval rows with another net weight than the tag, made on 02/12 by an earlier lane); F8-04 on B228-era data. F8-01 and F8-02 are build behaviour backed by source lines. Memory: the copy API/web peaked well under 1 GB together; no browser left open by this lane.

### Cleanup (27 Dec, ~05:10 IST)
- Copy API 4070 (pid 20004) and web 4071 (pid 5304) stopped; cluster 55487 stopped (`pg_ctl stop -m fast`) and `lanes\F8\pg` deleted; `lanes\F8\tmp` deleted; worktree `C:\Users\DELL\wt\win2-f8` removed (with node_modules, dist and the copied .next) and pruned from `git worktree list`; `F8-probe-*` shots deleted.
- Lab untouched and running: 4000 (pid 22996, /health 200), 4001 (pid 8496, /login 200), 55470 (pid 22336), same pids as at the start; lab build still 000aaaccf, `git status` 0 lines; `C:\Users\DELL\datacare-web` `git status` 0 lines. 55470 was only read (one read-only snapshot, one read-only check).
- Kept: `lanes\F8\` scripts (`f8db.cjs`, `verify.cjs`, `snap.cjs`, `sdiff.cjs`, `state.cjs`, `compare.cjs`, `opcmp.cjs`, `f8web.mjs`, `f8run.mjs`, `probe2.mjs`, `build.sh`, `start-*.sh`), captures (`cap-*.json`, `state-*.json`, `snap-*.json`, `baltr-*.json`, `ledger-*.json`, `balance-*.json`, `refresh-ny.txt`, `table.md`), logs. Screenshots: 83 files under `C:\Users\DELL\datacare-lab\evidence\final\` (prefix F8-).


## Lane X2

## X2: first real run of the cutover extractor (PR #618) and check (S3), 27 Dec 2026

Redacted under the real-data rule: no company code or name, no paths to the data, no rows and no amounts. Only the
tools' printed text, run times, exit codes, table counts and match / no match. Every output file stays on this laptop in a
folder outside any repository (the Mac's next step loads from there).

- Extractor: branch `agent/mac-cutover-extract` @ f5a8464a4, worktree `C:\Users\DELL\wt\win2-x2` (removed afterwards).
- Check: branch `agent/mac-cutover-transform` @ afcae80f7, worktree `C:\Users\DELL\wt\win2-x2b` (removed afterwards).
- Source `.\SQLEXPRESS`, Windows login, `--main=NextMain` (the lab's own main database), `--co=<redacted>`.
- No database was written to. My own checks were SELECT only, over a read-only connection.

### Company in NextMain

R24's company code and R25's company code are each **in** the lab's NextMain (`CO_MAST`), so there was no
`company-not-in-database`. Note: the shop's own main database is not on this laptop. The 27 rows that come from the main
database (AC_MAST_SRNO 21, CO_MAST 1, LOCT_MAST 1, LOGIN_MAST 3, YEAR_MAST 1, the same in both runs) are therefore the
**lab's mock rows, not the shop's**. That includes the CO_MAST findings below (`RTGS_TYPE`, trimmed `CO_NAME`).

### Runs

| Run | Time | Exit |
|---|---|---|
| R24, no option | 51.3 s | 2 (refused, nothing written) |
| R24, `--leave-out-other-editions` | 160.0 s | 0 |
| R25, no option | 51.1 s | 2 (refused, nothing written) |
| R25, `--leave-out-other-editions` | 48.4 s | 0 |
| check R24 | 2.2 s | 2 |
| check R25 | 0.3 s | 2 |

The first R24 run without the option (not timed) gave the same text and the same exit code 2.

#### R24 without the option (exit 2)

```json
{"kind":"datacare.cutover-extract/1","complete":false,"tables":0,"rows":0,"files":0,
 "absentTables":["REMARK_DATA"],"unknownTablesWithRows":0,
 "leftOutRows":{"CO_MAST":{"RTGS_TYPE":1}},"noCompanyRows":{},"leftOutTables":{},
 "refused":{"mustBeEmptyRows":{"AD_ADJ":26,"AD_DATA":8160,"AD_MAST":4,"AD_MEMB":877,"AD_OS":8194,"KR_DATA":17,
   "KR_DETL":22,"KR_IDTL":8,"LBR_DATA":3,"LBR_ISU_DETL":4,"PAY_DATA":3,"PAY_DETL":3},"unknownColumnRows":{}}}
Refused, nothing was written: see "refused" above.
```
These are the 12 other-edition tables, as expected (AD_* 5, KR_* 3, LBR_* 2, PAY_* 2).

#### R24 with `--leave-out-other-editions` (exit 0)

```json
{"kind":"datacare.cutover-extract/1","complete":true,"tables":100,"rows":30124,"files":66,
 "absentTables":["REMARK_DATA"],"unknownTablesWithRows":0,
 "leftOutRows":{"CO_MAST":{"RTGS_TYPE":1}},"noCompanyRows":{},
 "leftOutTables":{"AD_ADJ":26,"AD_DATA":8160,"AD_MAST":4,"AD_MEMB":877,"AD_OS":8194,"KR_DATA":17,"KR_DETL":22,
   "KR_IDTL":8,"LBR_DATA":3,"LBR_ISU_DETL":4,"PAY_DATA":3,"PAY_DETL":3}}
Done. The files in the local folder are the shop's own data: keep them on this machine. Only the text above may be shared.
```

#### R25 without the option (exit 2)

```json
{"kind":"datacare.cutover-extract/1","complete":false,"tables":0,"rows":0,"files":0,
 "absentTables":[],"unknownTablesWithRows":0,
 "leftOutRows":{"CO_MAST":{"RTGS_TYPE":1},"BAR_DATA":{"RE_TRFR":3},"CO_SET_NEW":{"CRYSTAL_RPT":1,"PRINT_ZOOM":1},
   "PR_DATA":{"RE_TRFR":1},"PR_DETL":{"RATE_WITH":1,"TAX_CODE":1},"RATE_CUT_DATA":{"RE_TRFR":2}},
 "noCompanyRows":{},"leftOutTables":{},
 "refused":{"mustBeEmptyRows":{"MLT_DATA":1,"MLT_DETL":2},"unknownColumnRows":{}}}
Refused, nothing was written: see "refused" above.
```
**Unlike R24**, R25 is refused for **MLT_DATA / MLT_DETL** only. It has no AD_*, KR_*, LBR_* or PAY_* rows for the company.

#### R25 with `--leave-out-other-editions` (exit 0)

```json
{"kind":"datacare.cutover-extract/1","complete":true,"tables":101,"rows":2108,"files":44,
 "absentTables":[],"unknownTablesWithRows":0,
 "leftOutRows":{"CO_MAST":{"RTGS_TYPE":1},"BAR_DATA":{"RE_TRFR":3},"CO_SET_NEW":{"CRYSTAL_RPT":1,"PRINT_ZOOM":1},
   "PR_DATA":{"RE_TRFR":1},"PR_DETL":{"RATE_WITH":1,"TAX_CODE":1},"RATE_CUT_DATA":{"RE_TRFR":2}},
 "noCompanyRows":{},"leftOutTables":{"MLT_DATA":1,"MLT_DETL":2}}
Done. The files in the local folder are the shop's own data: keep them on this machine. Only the text above may be shared.
```

### Files against the server (read-only COUNT / SUM)

Rows are counted for the company only. The SHA-256 and row count of every chunk of these five tables were also checked
against `extract.json`: all match, in both folders.

| Check | R24 | R25 |
|---|---|---|
| AC_DATA rows | match | match |
| SL_DETL rows | match | match (0 rows) |
| MAIN_STOCK rows | match | match |
| AC_MAST rows | match | match |
| BAR_DETL rows | match | match |
| AC_DATA sum DR_AMT, to the paisa | match | match |
| AC_DATA sum CR_AMT, to the paisa | match | match |

How the sums were taken: on the file side, an exact decimal sum of the float texts, rounded to 2 places. On the server
side, both `SUM(CAST(col AS decimal(38,10)))` and the plain float `SUM(col)`, each rounded to 2 places. Both match.

### Spot checks (native value read from the server against the file's text)

| Kind | R24 | R25 |
|---|---|---|
| float (AC_DATA.DR_AMT, not a whole number; the parsed double is identical) | match | match |
| date-time (AC_DATA.ENTRY_TIME, with a time of day) | match | match |
| text with trailing blanks (R24 AC_DATA.IT_DESC; R25 AC_MAST.AC_NAME, since R25's AC_DATA has no such text) | match | match |
| NULL (AC_DATA.BILL_DATE) | match | match |

All 10,300 float texts of R24 AC_DATA (and the 22 of R25) are in exponent form (style 3, 17 digits), as designed.

### Check (S3), `check.mjs check --from=<folder>`

#### R24: exit 2

```json
{"kind":"datacare.cutover-check/1","ready":false,"stops":["timeLost","noWebHome","rounded"],"tables":100,"rows":30124,
 "findings":{
  "CO_MAST":{"rows":1,"noWebHome":{"RTGS_TYPE":1},"trimmed":{"CO_NAME":1}},
  "BAR_DETL":{"rows":1329,"rounded":{"KR_FINE":{"rows":464,"netMillionths":20430,"largestMillionths":500},
     "ITM_FINE":{"rows":2,"netMillionths":50,"largestMillionths":300}}},
  "CONV_MAST":{"rows":4,"rounded":{"CURRENCY_RATE":{"rows":1,"netMillionths":2000,"largestMillionths":2000}}},
  "ITEM_MAST":{"rows":226,"trimmed":{"IT_CODE":1}},
  "MAIN_STOCK":{"rows":1856,"rounded":{"KR_FINE":{"rows":464,"netMillionths":20430,"largestMillionths":500},
     "ITM_FINE":{"rows":2,"netMillionths":50,"largestMillionths":300}},"timeLost":{"ENTRY_TIME":615}},
  "ROJ_MEL_DATA":{"rows":3179,"rounded":{"ITM_RATE":{"rows":3,"netMillionths":-7000,"largestMillionths":3000}}}}}
Not ready: see "stops" above. Nothing was changed.
```
- `rounded`: 464+2+1+464+2+3 = **936 rows**, as the Mac expected.
- The check also stops R24 on `timeLost` (**MAIN_STOCK.ENTRY_TIME, 615 rows**) and on `noWebHome` (**CO_MAST.RTGS_TYPE, 1
  row**; this row comes from the lab NextMain).
- `respelled`: none. `trimmed`: CO_MAST.CO_NAME 1 and ITEM_MAST.IT_CODE 1.

#### R25: exit 2

```json
{"kind":"datacare.cutover-check/1","ready":false,"stops":["timeLost","noWebHome","rounded"],"tables":101,"rows":2108,
 "findings":{
  "CO_MAST":{"rows":1,"noWebHome":{"RTGS_TYPE":1},"trimmed":{"CO_NAME":1}},
  "BAR_DATA":{"rows":3,"noWebHome":{"RE_TRFR":3}},
  "CONV_MAST":{"rows":1,"rounded":{"CURRENCY_RATE":{"rows":1,"netMillionths":-2000,"largestMillionths":2000}}},
  "CO_SET_NEW":{"rows":1,"noWebHome":{"PRINT_ZOOM":1,"CRYSTAL_RPT":1}},
  "MAIN_STOCK":{"rows":12,"timeLost":{"ENTRY_TIME":11}},
  "PR_DATA":{"rows":1,"noWebHome":{"RE_TRFR":1}},
  "PR_DETL":{"rows":1,"noWebHome":{"RATE_WITH":1,"TAX_CODE":1}},
  "RATE_CUT_DATA":{"rows":2,"noWebHome":{"RE_TRFR":2}}}}
Not ready: see "stops" above. Nothing was changed.
```
- `noWebHome`: CO_MAST.RTGS_TYPE 1, BAR_DATA.RE_TRFR 3, CO_SET_NEW.PRINT_ZOOM 1, CO_SET_NEW.CRYSTAL_RPT 1, PR_DATA.RE_TRFR 1,
  PR_DETL.RATE_WITH 1, PR_DETL.TAX_CODE 1, RATE_CUT_DATA.RE_TRFR 2. That is **11 filled values in 9 rows**. The Mac expected
  14, so this is a **difference from the expectation**.
- The check also stops R25 on `rounded` (CONV_MAST.CURRENCY_RATE, 1 row) and `timeLost` (MAIN_STOCK.ENTRY_TIME, 11 rows).
- `respelled`: none. `trimmed`: CO_MAST.CO_NAME 1.

### Local files (stay on this laptop, never shared)

- one folder per year (R24, R25): the chunk files, `extract.json` and `LOCAL-ONLY-rounding.json`
  (the last one written by the check).
- a logs folder: the printed text, the run times and the exit codes.
- a local-only spot folder: the spot samples and the file-side sums. They hold real values.
- The empty folders of the refused runs were removed.
