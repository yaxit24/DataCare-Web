# Win(2) practical-test day P7 "Closing" and the B297 warning seen on a copy (R12) (27 Dec 2026)

Follow-up of [WIN2-PRACTICAL-4](WIN2-PRACTICAL-4.md) (MK1, R11, A2). P7 is the last shop day: Daily Rate, the four cash and bank vouchers and a
contra on both apps, then the closing reports (Cash Bank, Tag Stock, Stock Report, Sales Report, Purchase Rpt, Gst Report, Ledger Report) and a web
Data Refresh check. R12 looked once, on `main`, that the B297 "nothing posted" warning shows in the Data Refresh > Account preview of the lab year.
Lab data only (Next23 is invented lab data, so voucher numbers and lab party names are shown). Asked and numbered on issue #480. Earlier:
[P1-P3 and B1-B3](WIN2-PRACTICAL-1.md), [P4-P5 and B4](WIN2-PRACTICAL-2.md), [P6 and R8-R10](WIN2-PRACTICAL-3.md),
[MK1, R11 and A2](WIN2-PRACTICAL-4.md).

| Run | What | Build tested |
|---|---|---|
| P7 | shop day "Closing": Daily Rate; Cash Received, Cash Payment, Bank Received, Bank Payment, Contra Entry; Cash Bank, Tag Stock, Stock Report, Sales Report, Purchase Rpt, Gst Report (Gstr 1, Gstr 3), Ledger Report with desktop prints; web Data Refresh > Account check of 12 families (no Apply) | desktop NextDm Lite (lab build July 2025), company 01, 2023-24 (Next23), date 22/12/2023; web `main` **2edd3f09**, company 01, 2026-27, date 22/12/2026 |
| R12 | Data Refresh > Account preview of all 12 families on the lab year Next23 as stored, isolated cluster only, no Apply: does the B297 warning show on 081/00008 and 020/00001? | web `main` **2edd3f09**, against Next23 as stored (tenant `replay-next23`, isolated cluster) |

The results sheet (section 4 of `PRACTICAL-TEST.md`) is updated in this PR for Daily Rate, Cash Received, Cash Payment, Bank Received, Bank Payment,
Contra Entry, Cash Bank, Tag Stock, Stock Report, Sales Report, Purchase Rpt, Gst Report, Ledger Report, Data Refresh and Data Backup. Nothing was
written to SQL Server (read-only SELECTs); no desktop Data Refresh, Backup, Year Create or Balance TrFr; no desktop setting, book, COL_MAST or
PRINT_MAST changed; R12 wrote only preview audit rows on the isolated copy.

## Summary

- **Money, stock and tax.** No web fault. Every P7 voucher wrote the same AC_DATA, CASH_DATA and ROJ_MEL_DATA on both apps (cash -19,000, bank
  +21,000), and the P-lane cash and bank movement of every day P1-P7 is equal on both apps. The only figure that differs is a report print (Gstr 1
  credit-note sign, P7-01 = B298 below); TAX_DATA is equal.
- **P7 accepted (Mac); all seven shop days P1-P7 are done on both apps.** Rulings (Mac, #480):
  - P7-01 = **B298** (Gst Report > Gstr 1 print: the lab desktop prints credit notes positive and adds them, the web prints them negative and
    subtracts, as `Gstr_1.xml:248-305` says): **the web stays, no change.** The lab's `Report\Gstr_1.rpt` is **116,380 bytes dated 25/11/2019**,
    one of the two copies the Mac holds (the other is 115,389 bytes): **closed as "older report file, not copied".**
  - **P7-02** (desktop Stock Report Item grid leaves out credit note 346/00011 that its own print counts; the web grid adds up): **recorded, no web
    change.**
  - **P7-03** (desktop Cash / Bank grid Remark cell is off the Enter path and its text is not saved; the web Remark is the desktop It Desc):
    **recorded, no web change.**
  - Desktop receipt View `0x800A5023` (CashBankBill.rpt): LAB-SETUP (suspected), as SalesBillA4Gst; all report previews work.
  - The 400-row scrolling check waits for #611 (not on `main` at 2edd3f09).
- **R12** (main 2edd3f09, Next23 as stored, isolated copy, preview only): **B297 closed.** The warning text shows on **081/00008** (Order Cancel)
  and **020/00001** (Sales Order), both `missing`, and on Sales 026/00003 (Sales Apply is blocked there anyway, older-build numbering). Counts are
  those of R11 on every family (Order Cancel 7/0/1 of 8, Sales Order 12/0/1 of 13); Apply stays offered, as decided ("warned, not refused").
- **Lab setup.** Desktop lab build July 2025; the lab's Gstr_1.rpt is the 2019 file; receipt View fails with the Crystal COM error class seen on
  Sales View. Web report screens of the lab day also hold other lanes' vouchers; the comparisons use the P-lane vouchers.

## Lane P7

## P7: practical test, shop day P7 "Closing" (Win(2), lane P7, 27 Dec 2026)

Desktop: NextDm Lite (Jul 2025 build), company 01, 2023-24 (DB Next23), dates 22/12/2023. Web: http://127.0.0.1:4001, main **2edd3f09**,
company 01, 2026-27, dates 22/12/2026. Continues from P1-P6, A2 and MK1 (P1 RAMESH 000218 / 100235, P1 SONI SUPPLIERS 000219 / 100236,
P1 WHOLESALE TRADERS 000220 / 100237, P1 SHREE MAHALAXMI 000221 / 100238, cash 00001 / CASH, bank 00075 / BANK). Helpers `lanes\P7\`: `d.py` + `st.py`
(guarded desktop, screenshots of the DataCare window only, cropped at y 728), `closeview.py`; `sqd.sh` / `sqj.py` read-only desktop SQL through
`sqlcmd -K ReadOnly` (SELECT/WITH only; the PowerShell helper takes 23 s a call on this laptop, sqlcmd 0.4 s); `bal.py` balances; web `rate.mjs`, `cb.mjs`
(cash/bank vouchers), `run.mjs` + `con7.txt` (contra), `wcb.mjs` (Cash Bank), `wledr.mjs`, `wrep.mjs` (tag, stock, sales, purc, gst grids), `wgst.mjs`
(Gstr prints), `wdr.mjs` / `wdr2.mjs` / `wdr3.mjs` (Data Refresh check only). Screens `evidence\practical\P7-*-desk.png` / `-web.png`. Source
`NextDm <FILE>.cs:<line>` = `unified/src/csharp_nextdm/DataCareNext/`.

Desktop locks (LANE=P7): 02:39-02:49 (Daily Rate + five vouchers), 02:53-03:04 (reports), 03:16-03:17 (GSTR-1 page 1); each released. Desktop left on
company 01 2023-24 main window, Tran 1 ribbon, no tab open ([`P7-main3-desk.png`](../evidence/practical/P7-main3-desk.png)). No setting, COL_MAST, book or PRINT_MAST changed. Nothing forbidden run.

**#611 had not landed** (`git log origin/main` head 2edd3f09 = #609), so the 400-row scrolling check was not done.

### URGENT (money, fine, stock or tax wrong)

**No posting difference.** Every P7 voucher wrote the same AC_DATA (codes, Dr/Cr, LEDR_KEY suffixes 101/102, 105/106, 107/108, 101/202), CASH_DATA and
ROJ_MEL_DATA on both apps; cash and bank moved the same (cash -19,000, bank +21,000); the P-lane cash and bank movement of every day P1-P7 is equal.

One **tax report figure** differs (report only, TAX_DATA equal):
- **Gst Report > Gstr 1 print, December: credit notes.** Lab desktop (lab build July 2025, its `Report\Gstr_1.rpt` is dated **25/11/2019**) prints every
  credit note **positive and adds it** to the Grand Total: CR-00009 P1 RAMESH **+58,040.00 / CGST +870.60 / SGST +870.60 / +59,781.00**, CR-00008 C2 PUNE
  +75,663 / IGST +2,269.89 ([`P7-gst-r1b-desk.png`](../evidence/practical/P7-gst-r1b-desk.png), [`P7-gst-r1c-desk.png`](../evidence/practical/P7-gst-r1c-desk.png)). Web prints them **negative and subtracts**: CR-00003 P1 RAMESH **-58,040.00 /
  -870.60 / -870.60 / -59,781.00**, CR-00002 -75,663 / -2,269.89 (`P7-gstr_1-2026-12-01-2026-12-31.pdf`). The extracted report
  `extraction_output/rpt_xml/Gstr_1.xml:248-305` negates every amount whose `TAX_SIGN` is not `+` (@GrossVal, @CGST, @SGST, @IGST, @TotAmt), and
  TAX_DATA.TAX_SIGN is `-` on the credit notes of both apps, so **the web follows the rpt XML; the lab's 2019 rpt file does not**. Label: LAB-SETUP
  (suspected), settled by the rpt XML for the web; the Mac decides which rpt the customer ships (P7-01).

### Results sheet (section 4 lines, commit 2edd3f09, day P7)

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Other | Daily Rate | the new rate fills the same day | measured | PASS 2edd3f09 (22/12: 62,000 / 75,000, the same group grid on both: 916 57,040, C5H 667 / 687 / 675, FSL 750, SL 600; `Data Are Saved.` on both) | — | P1 P4 P5 P6 P7 |
| Transaction | Cash Received | customer balance falls, cash rises, receipt prints | measured; receipt View LAB-SETUP | PASS 2edd3f09 (001/00008 = RCT/00015, P1 RAMESH 5,000: AC_DATA 101/102, CASH_DATA, ROJ_MEL equal; party label 969.96 Dr / 43,799.80 Dr shown before the amount on both; cash label 83,417 -> 88,417 Dr); remark column: P7-03 (record) | desktop Print Menu after save; desktop View `Error Found: Exception from HRESULT: 0x800A5023` (CashBankBill.rpt, TR_CASH.cs:3279-3325) LAB-SETUP (suspected), web receipt print not compared | P3 P7 |
| Transaction | Cash Payment | supplier or expense, cash falls | measured | PASS 2edd3f09 (002/00005 = PAY/00005, P1 SONI 4,000; party label 28,568 Cr (desktop, MK1 data) and the same rows) | — | P2 P4 P7 |
| Transaction | Bank Received | bank rises; cheque number and date | measured | PASS 2edd3f09 (005/00006 = BKR/00008, P1 WHOLESALE 7,000, chq 778899, HDFC BANK, clearing = voucher date on both; Enter path AcCode, It Desc/Remark, Bank Name, Chq Ac Name, Chq No, Clearing Dt, Amount, Charges, Kasar, next row on both (U241)) | — | P4 P5 P7 |
| Transaction | Bank Payment | bank falls; cheque number and date | measured | PASS 2edd3f09 (010/00007 = BKP/00011, P1 SONI 6,000, chq 004519, SBI; Chq Ac Name filled with the payee on the pick on both; desktop extra `Chq` button in the bar) | — | P2 P4 P7 |
| Transaction | Contra Entry | cash to bank and back; both books agree | measured | PASS 2edd3f09 (017/00008 = CON/00010, BANK Dr / CASH Cr 20,000; row 1 DR, Enter CrAmt then DrAmt (U264), row 2 CR, its amount not prefilled on both; unequal save refused on the web with the desktop text `You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....` (my step error, nothing saved)) | — | P5 P7 |
| Report | Cash Bank | closing cash equals the money counted | measured | PASS 2edd3f09: the P7 rows equal (cash: Payment 4,000 Cr, Receipt 5,000 Dr, Contra 20,000 Cr; bank: Payment 6,000 Cr, Received 7,000 Dr, Contra 20,000 Dr); desktop day: cash op 83,417 -> cl 64,417 Dr, bank op 89,220 -> cl 68,220 Cr; web day holds other lanes' vouchers (V16, V17, Q1) so its opening/closing differ by lab data; since P1 the P-lane movement is equal each day (table below) | desktop Print -> preview `Ledr Report From 22/12/2023 To 22/12/2023` works ([`P7-cb-print-desk.png`](../evidence/practical/P7-cb-print-desk.png)); web print not opened | P2 P3 P5 P7 |
| Report | Tag Stock | exactly the tags in the tray | measured; print works | PASS 2edd3f09: Stock Tag (Gold, 01/04 - 22/12) equals the SQL tray on each app (desktop 16 rows / 16 pcs / 90.000 g gross / 88.500 net; web 29 rows / 29 pcs / 121.250 g, 27 tags of which two of 2 pcs); every P1/P2 tag (ORG00024-33 / ORG100058-67) is out on both; ORG00007 2 pcs (desktop) vs ORG100015 1 pc (web) = the P6 recorded delete; It Type opens on Gold on both | desktop print `Tag Wise Stock As on Date 22/12/2023` works ([`P7-tag-print-desk.png`](../evidence/practical/P7-tag-print-desk.png)) | P1-P5 P7 |
| Report | Stock Report | opening + in - out = closing | measured; print works | PASS 2edd3f09 for P1GLD once the desktop-only vouchers are set aside (web Op 5 / 43.373, Pr 11 / 85.450, In 9 / 52.050, Ou 12 / 75.150, Sl 14 / 106.223, Cl -1 / -0.500; desktop In 10 / 54.050 (+346/00010 MK1), Sl 15 / 111.223 (+026/00024 P5), Cl 0 / 1.500 (+346/00011 MK1)); desktop grid does not add up: P7-02 | desktop print `Item Wise Stock From Date 16/12/2023 To 22/12/2023` adds up ([`P7-stk-print-desk.png`](../evidence/practical/P7-stk-print-desk.png)) | P1-P5 P7 |
| Report | Sales Report | bill total, tax, tender and labour of each bill | measured; print works | PASS 2edd3f09: every P-lane bill equal on both (Net / Disc / Tax / Bill Tot: 63,591 / 0 / 1,907.73 / 65,499; 31,784 / 953.52 / 32,738; 49,748 / 777 / 1,469.13 / 50,440; 39,066 / 1,171.98 / 40,238; 126,975 / 3,809.25 / 130,784; 61,540 / 1,846.20 / 63,386; 30,995 / 929.85 / 31,925; 37,800 / 1,134 / 38,934; 12,408 / 372.24 / 12,780; estimates 3,276 and 31,020); the same question `Sales Return (Creditnote) Report` Yes/No on both (answered No) | desktop preview `Sales Report From 16/12/2023 To 22/12/2023` ([`P7-sr-rep2-desk.png`](../evidence/practical/P7-sr-rep2-desk.png), [`P7-sr-rep3-desk.png`](../evidence/practical/P7-sr-rep3-desk.png)); web in page ([`P7-sr-rep-web.png`](../evidence/practical/P7-sr-rep-web.png)) | P7 |
| Report | Purchase Rpt | the same for purchases and returns | measured; print works | PASS 2edd3f09: P2 purchases 446,507 + 13,395.21 = 459,902 and 81,174 + 2,435.22 = 83,609; returns 91,667 and 56,525 + 1,695.75 = 58,221; URD 27,712 and 9,920 equal on both; From opens on 01/04 on both (U07); returns are added into the grand total on both | desktop preview `Purchase Report From 16/12/2023 To 22/12/2023` ([`P7-pr-rep-desk.png`](../evidence/practical/P7-pr-rep-desk.png), [`P7-pr-rep2-desk.png`](../evidence/practical/P7-pr-rep2-desk.png)) | P7 |
| Report | Gst Report | taxable value and tax per rate; equals the bills | measured; print works | PASS 2edd3f09 per invoice (T1-00017..00027 = T1-00026..00035: values, CGST/SGST, IGST 3,809.25, totals equal, discount bill 48,971 / 734.57 on both); **DIFF P7-01** (credit-note sign in the Gstr 1 print, URGENT list); State Code blank for P1 parties on the web = lab data (web company has no state, P1 note) | desktop Gstr 1 and Gstr 3 previews work; web Gstr 1 / Gstr 3 download PDFs (G57); web Grid Gstr 1 asks `Please Select Section Type And Try...` (the desktop has no grid button) | P3 P7 |
| Report | Ledger Report | every voucher of the day, running balance, drill | measured; print works | PASS 2edd3f09: P1 RAMESH 22/12: Op 969.96 Dr -> Cash Rec 5,000 -> 4,030.04 Cr (desktop) and 43,799.80 Dr -> 38,799.80 Dr (web) = the same 5,000 movement (the opening gap is the recorded P5 desktop-only bill and the P6 delete); list: P1 SONI 18,568 Cr / 12,388 Cr (gap 6,180 = MK1 desktop-only 035/00002), P1 WHOLESALE 7,000 Cr and Dr Gold 28.571, Silver 1.00 on both; drill by double click on both | desktop `Ledr` print asks `Hz Repor With Gold and Silver....` Yes/No; No -> `Ledr Report As On 22/12/2023` works ([`P7-ledr-print2-desk.png`](../evidence/practical/P7-ledr-print2-desk.png)); web print not opened | P1-P5 P7 |
| Company | Data Refresh | the check finds nothing on a clean day | web only | web check only on tenant default, 2edd3f09: Account preview + `Check vouchers` per family: Contra 1 match / 9 differs (HD_VCH_NO, MAIN_USER of older vouchers; **CON/00010 of P7 matches**), Fine Jv 8 / 0, Cash/Bank **39 / 0** (all P7 cash/bank vouchers match), Purchase 7 / 1 / 30 unverified (041/00027 = B280 row saved before the fix), Sales 15 / 24 / 1 (day-book keys of older SL/00001-00024; SL/00001-00007 taxable without the discount), Purchase Return 2 / 0 / 12, Party Opening 9 / 0, Sales Return 10 / 0 / 7, Order Cancel 0 / 0 / 8, Sales Order 14 / 0, Wholesale 12 / 8 (MAIN_USER), Wh Sales Return 0; **no Apply**; desktop not run (forbidden) | — | R8 R9 R10 P7 |
| Company | Data Backup | the file restores with the same totals | web only | not run on tenant default (rule): covered by B1-B4 on copies; desktop Backup forbidden, by source (UT_BKP.cs:1126-1131, LAB.md 4c) | — | B1-B4 |

#### Cash and bank since P1 (P-lane vouchers only: ledger leg = a P1 party, or the P5/P7 contras)
| day | cash desktop | cash web | bank desktop | bank web |
|---|---|---|---|---|
| P1/P2 16/12 | -184,117 | -184,117 | -184,118 | -184,118 |
| P3 17/12 | +35,802 | +35,802 | +12,738 | +12,738 |
| P4 18/12 | +80,591 | +80,591 | +2,000 | +2,000 |
| P5 19/12 | -7,000 | -7,000 | +26,100 | +26,100 |
| MK1 21/12 (desktop only) | -32,680 | — | +6,000 | — |
| P7 22/12 | -19,000 | -19,000 | +21,000 | +21,000 |
P6 20/12 moved no cash or bank on either.

#### Books after the day (AC_DATA, `bal.py`)
| account | desktop | web | note |
|---|---|---|---|
| P1 RAMESH | 4,030.04 Cr, gold 5.250 Dr | 38,799.80 Dr, gold 5.250 Dr | P7 -5,000 on both; gap 42,829.84 = web SL/00034 kept (59,781.20, P6 recorded delete) - desktop-only 026/00024 (16,951) + 0.36 paise |
| P1 SONI | 18,568 Cr | 12,388 Cr | P7 +10,000 Dr on both; gap 6,180 = MK1 desktop-only 035/00002 |
| P1 WHOLESALE | 7,000 Cr, gold 28.571 Dr, silver 1.000 Dr | same | P7 -7,000 on both |
| cash | 64,417 Dr | 214,579 Dr | P7 -19,000 on both; other lanes' web vouchers |
| bank | 68,220 Cr | 15,000 Cr | P7 +21,000 on both |
| sales / GST / purchase | no P7 movement on either | other lanes moved the web day | — |
Two sides: every P7 voucher balances on both (Dr = Cr). The full ledger lists do not balance on either lab copy (desktop Dr 36,81,784.12 / Cr 36,68,281.93,
gold 65.791 / 32.141; web 48,80,044.46 / 48,68,042.89, gold 79.618 / 61.926): old lab data plus the same paise pattern on both (bills whose round-off
paise are not posted: 026/00017 0.27 = SL/00026 0.27, 026/00018 0.48 = SL/00027, 026/00019 -0.13 = SL/00028, 026/00020 0.02 = SL/00030, 026/00021 -0.25 =
SL/00029, 026/00022 -0.20 = SL/00031, 026/00023 0.15 = SL/00032, 026/00027 -0.24 = SL/00035, 041/00012 0.21 = 041/00027, 041/00013 0.22 = 041/00028,
048/00007 0.25 = PRT/00012). No fine moved on P7.

### Findings

#### P7-01 [B, report] Gst Report: the Gstr 1 print adds credit notes on the lab desktop, the web subtracts them
- **Ruling (Mac, #480): B298, the web stays, no change.** The lab file is 116,380 bytes dated 25/11/2019, one of the two copies the Mac
  holds (the other 115,389 bytes): closed as "older report file, not copied".
- Severity: medium (statutory report figure; TAX_DATA itself is equal on both apps).
- Scenario: both apps, Reports > Gst Report, From 01/12, To 31/12 (2023 / 2026), Section Type blank, button **Gstr 1** (desktop preview; web downloads
  `Gstr_1-<from>-<to>.pdf`). Credit notes in the month: P6's 346/00009 = 346/00003 (P1 RAMESH, 58,040 + 1,741.20), P3's 346/00008 = 346/00002 (C2 PUNE IGST).
- Desktop (lab build July 2025): CR-00009 `58040.00 | 1.50 870.60 | 1.50 870.60 | 59781.00`, CR-00008 `75663.00 3.00 2269.89 ... 77933.00`, all CR rows
  positive; Grand Total 10,89,137.00 / IGST 7,039.14 / CGST 12,817.49 / SGST 12,817.49 / 11,21,812.00 ([`P7-gst-r1b-desk.png`](../evidence/practical/P7-gst-r1b-desk.png), [`P7-gst-r1c-desk.png`](../evidence/practical/P7-gst-r1c-desk.png)).
  `RP_GST.cs:1942-1957` loads `Report\Gstr_1.RPT` over TAX_DATA; the lab file is dated 25/11/2019.
- Web 2edd3f09: CR-00003 `-58,040.00 | -870.60 | -870.60 | -59,781.00`, CR-00002 `-75,663.00 | -2,269.89 | -77,933.00`; Grand Total 12,91,216.00 net of
  the credit notes (`P7-gstr_1-2026-12-01-2026-12-31.pdf`).
- Rows (SQL): TAX_DATA of the credit notes on both: BOOK_NAME `SALES RETURNE`, TAX_SIGN `-`, NET 58,040, TAX 870.60 x2, TOT 59,781 (desktop 346/00009, web
  346/00003); IGST 2,269.89 on 346/00008 / 346/00002.
- Source: `extraction_output/rpt_xml/Gstr_1.xml:248-305`: `@GrossVal`, `@CGST`, `@SGST`, `@IGST`, `@TotAmt` = `if {TAX_DATA.TAX_SIGN} = "+" then x else -x`.
  The web matches the XML; the lab rpt behaves otherwise.
- LAB-SETUP (suspected): old report file in the lab install (2019). Not proven until the Mac checks the Gstr_1.RPT that ships with the customer's current
  build.
- Proposed plan-row text: "Gst Report Gstr 1 print: the lab desktop (Gstr_1.rpt of 25/11/2019) prints credit notes positive and adds them to the Grand
  Total; the web prints them negative per Gstr_1.xml:248-305 (TAX_SIGN '-'). Mac: confirm the shipped Gstr_1.RPT; if it negates, record as SAME
  (lab file old); if not, the web follows it."
- Verify: Gstr 1 for a month with one credit note: the CR row's sign and the Grand Total equal the shipped rpt's preview.

#### P7-02 [record] Stock Report (Item tab): the desktop grid leaves out one credit note that its own print counts; the web grid adds up
- Severity: low (desktop display; the print and the web agree with the stock rows).
- Desktop 16/12-22/12/2023, Gold, Item: P1 GOLD CHAIN `Op 5 / 43.373, Pr 11 / 85.450, In 10 / 54.050, Ou 12 / 75.150, Sl 15 / 111.223, Cl (blank) / 1.500`:
  43.373 + 85.450 + 54.050 - 75.150 - 111.223 = -3.500, not 1.500; GOLD ORNAMETNS likewise (-25.5 vs -18.5) ([`P7-stk-item-desk.png`](../evidence/practical/P7-stk-item-desk.png)). The print of the
  same report has `In 22 / 144.500, Out 27 / 186.373, Cl - / 1.500` and adds up ([`P7-stk-print-desk.png`](../evidence/practical/P7-stk-print-desk.png)). The 5.000 g missing from the grid is credit note
  346/00011 (MK1, P1GLD 1 pc 5 g, CRNOT, STK_DATE 21/12/2023); 346/00010 (2 g, same day, same type) is in the grid's In. No column shows it.
- Web: `Op 5 / 43.373, Pr 11 / 85.450, In 9 / 52.050, Ou 12 / 75.150, Sl 14 / 106.223, Cl -1 / -0.500`: adds up ([`P7-stk-item-web.png`](../evidence/practical/P7-stk-item-web.png)).
- No web change proposed; for the Mac's desktop knowledge (RP_STOCK grid query vs the print, or a hidden column of the lab COL_MAST: not settled).

#### P7-03 [record] Cash / Bank vouchers: the desktop grid's Remark cell is not on the Enter path and a remark typed there is not saved
- Desktop: after Amount, Enter goes to Kasar and then to the next row's AcCode ([`P7-cp-k-desk.png`](../evidence/practical/P7-cp-k-desk.png)); the Remark column is reached only by mouse. I typed
  `P7 CASH REC` / `P7 CASH PAY` / `P7 BANK REC` / `P7 BANK PAY` into it ([`P7-cr-ready-desk.png`](../evidence/practical/P7-cr-ready-desk.png), [`P7-bp-ready-desk.png`](../evidence/practical/P7-bp-ready-desk.png)): CASH_DATA.IT_DESC is **blank** on
  all four (SQL); the remark the desktop keeps is the It Desc box under the grid (Enter stop after the party, `TR_CASH.cs:3757-3797`, U203 / U241).
- Web: Remark column = the desktop It Desc, on the Enter path after Party, saved to IT_DESC ([`P7-cr-ready-web.png`](../evidence/practical/P7-cr-ready-web.png)). Same rule as recorded in U203; the
  desktop's extra cell loses text. No web change.

#### Smaller observations (no plan row proposed)
- LAB-SETUP (suspected): desktop receipt View `Error Found: Exception from HRESULT: 0x800A5023 Click Ok to Exit.` ([`P7-cr-view-desk.png`](../evidence/practical/P7-cr-view-desk.png)) although
  `Report\CashBankBill.rpt` exists (28/02/2025); same error class as SalesBillA4Gst. Cash Bank, Ledger, Tag Stock, Stock, Sales, Purchase, Gstr 1, Gstr 3
  previews all work.
- Both apps show today's weekday in the Day box after an old date is typed (desktop `Saturday` for 22/12/2023, web `Sunday` for 22/12/2026): same quirk.
- Desktop Contra account help lists every account (CASH ADJUST A/C first for `CASH`); I picked the wrong one and corrected it by code. Web: `CASH` typed
  took the CASH account directly. Not compared further.
- Desktop Cash Bank: Enter after Party Code keeps the cursor there and runs; web Enter moves to Book. Desktop rows sort by book name (Cash Payment, Cash
  Received, Contra), web the same by its book names (Contra, Payment, Receipt).
- Web report screens put other lanes' vouchers (V14-V19, Q1, W1) in the lab day; the comparisons above use the P-lane vouchers.
- Data Refresh preview and the 12 family checks recorded 13 preview POSTs on the web (no Apply); P7's own vouchers all `match`.

### Timings
Web (my fixed waits included): voucher pages open 2.2-2.4 s incl. 1.2 s settle (**1.0-1.2 s, about 1 s**; the first one 6.6 s with a session refresh);
party typed -> picked 1.21-1.23 s incl. 0.6 s wait; voucher save 1.53-1.57 s incl. 1.5 s wait (under 0.1 s); Contra save 1.27 s incl. 1.2 s; Ledger
Report open 6.4 s incl. 1.2 s settle (**over 1 s**, possibly a session refresh), drill 2.5 s incl. 2.5 s wait; Stock Tag / Item 2.5 s incl. 2.5 s wait;
Sales / Purchase report 4.0 s incl. 4 s wait; Data Refresh family check 2.5-3 s each. Desktop: forms open within 1-2 s, saves under 1 s, Crystal
previews 3-5 s.

### Data created
Desktop (Next23, 22/12/2023): RATE_MAST 22/12/2023 (62,000 / 75,000); Cash Received **001/00008** (P1 RAMESH 5,000); Cash Payment **002/00005**
(P1 SONI 4,000); Bank Received **005/00006** (P1 WHOLESALE 7,000, chq 778899, HDFC BANK); Bank Payment **010/00007** (P1 SONI 6,000, chq 004519, SBI);
Contra **017/00008** (BANK Dr / CASH Cr 20,000). Reports only viewed.
Web (tenant default, 01, 22/12/2026): RATE_MAST 22/12/2026; Receipt **RCT/00015**; Payment **PAY/00005**; Bank Received **BKR/00008**; Bank Payment
**BKP/00011**; Contra **CON/00010** (one earlier contra save refused 400, nothing written); Data Refresh preview runs (check only). GST PDFs saved as
evidence.

### Coverage
Through both screens: Daily Rate; Cash Received, Cash Payment, Bank Received, Bank Payment (Enter walk, help pick, labels, save, Print Menu on the
desktop); Contra (walk, unequal refusal text on the web); Cash Bank (cash and bank, day); Ledger Report (list, P1 filter, drill, day range); Tag Stock
(Stock Tag, Gold); Stock Report (Item, period P1-P7); Sales Report; Purchase Rpt; Gst Report (Gstr 1 all rows, Gstr 3); desktop prints of Cash Bank,
Ledger, Tag Stock, Stock, Sales, Purchase, Gstr 1, Gstr 3 (View); web Gstr 1 / Gstr 3 PDFs and report grids. Web only: Data Refresh > Account check of
12 families (no Apply). By SQL: postings, CASH_DATA, ROJ_MEL, tag tray, stock rows, balances, voucher balance. Not done: web prints of receipt, Cash
Bank, Ledger, Stock, Tag Stock; the drill from a report to the voucher and back; desktop receipt print (LAB-SETUP); Data Backup (rule); desktop Data
Refresh and Backup (forbidden); 400-row scroll check (#611 not merged); a User login.

## Lane R12

## R12: #608 "nothing posted" warning in the Data Refresh > Account preview, lab year Next23 as stored (main 2edd3f09)

Lane R12, 27 Dec 2026. Lab data only. **Preview only, no Apply.** Isolated cluster 55497, tenant `replay-next23`. Nothing on
55470, tenant default, SQL Server, `C:\DataCareNextS\SqlData\`, the repo or the desktop.

### Short answer
- **081/00008 (Order Cancel, half-saved): the warning shows.** Status `missing`, preview sample:
  `081/00008: missing (AC_DATA -0 +2 ~0, ROJ_MEL_DATA -0 +1 ~0) - nothing of this voucher is posted; Apply posts it whole, its cash and bank amounts too. If its saving was never completed, open the voucher and correct or delete it first`
- **020/00001 (Sales Order, half-saved): the warning shows.** Status `missing`, preview sample:
  `020/00001: missing (AC_DATA -0 +2 ~0, ROJ_MEL_DATA -0 +1 ~0) - nothing of this voucher is posted; Apply posts it whole, its cash and bank amounts too. If its saving was never completed, open the voucher and correct or delete it first`
- One other voucher gets it: **Sales 026/00003** (`missing`, same text). The Sales family's Apply is blocked anyway (older build
  ledger-line numbering), so on this year it is shown only.
- Counts (match / differs / missing / orphan / locked / unverified of total): **Order Cancel 7/0/1/0/0/0 of 8**; **Sales Order
  12/0/1/0/0/0 of 13**. Same as R11. Both previews: risk `danger`, `applyAvailable: true`, not refused, diffs AC_DATA +2, ROJ_MEL_DATA +1
  (so Apply stays offered and would still post the two vouchers; #608 adds a warning only, as designed: `accountRefresh.ts:391-394`
  comment "The data cannot tell which. The desktop posts every stored voucher again (MS_UPDATE.cs:2354-2562), and so does Apply").

Note on wording: the Mac's summary paraphrased the text; the exact source string is `NOTHING_POSTED`,
`web/apps/api/src/modules/utilities/accountRefresh.ts:285-286`, added to a voucher's `warnings` when its status is `missing`
(line 394) and appended to the preview sample after " - " (`sampleOf`, line 555).

### Setup
- Lab build worktree `C:\Users\DELL\wt\lab-build` at 2edd3f09 (read-only; its built `dist` used, nothing built or edited).
- Cluster 55497 started; `prisma migrate status` (lab-build `packages/db`, datasource 127.0.0.1:55497): **83 migrations, up to date**,
  nothing applied.
- `replay-next23` reused (R11's load, after R11's exact Undo): SL_ORD_ADJ 081/00008 1 row, AC_DATA 081 = 7 vouchers, 020 = 11
  vouchers: as stored. Not reloaded.
- Script `realdata\scripts\r12\preview.mjs` (refuses unless DATABASE_URL is 127.0.0.1:55497): calls `previewRepair` (the screen's
  preview endpoint function) and `accountCheck` (the screen's check list) per family. No password change, no backup, no Apply.
  Outputs `realdata\out\n23-r12\preview.json` (Order Cancel, Sales Order) and `preview-others.json` (the other 10 families).

### All families (check summary; vouchers with the warning)
| family | match/differs/missing/orphan/locked/unverified of total | warning on | Apply |
|---|---|---|---|
| Order Cancel | 7/0/1/0/0/0 of 8 | 081/00008 | available |
| Sales Order | 12/0/1/0/0/0 of 13 | 020/00001 | available |
| Sales | 0/27/1/0/0/1 of 29 | 026/00003 | blocked (older build numbering) |
| Purchase Rtn | 10/1/0 of 11 | none | available |
| Sales Return | 12/6/0 of 18 | none | available |
| Party Opening | 13/0/0 of 13 | none | available |
| Purchase | 0/11/0/0/0/9 of 20 | none | available |
| Contra | 6/1/0 of 7 | none | available |
| Wh Sales | 7/0/0 of 7 | none | available |
| Cash/Bank | 19/3/0 of 22 | none | blocked (older build cash day book) |
| Fine Jv | 5/1/0 of 6 | none | available |
| Wh Sales Return | 0 of 0 | none | not verified, preview only |

Identical to R11's counts on every family: the warning is the only change visible here.

### Coverage / rules
- Preview of all 12 families, no Apply. Writes on the copy only: 12 `data_repair_run` rows state `previewed` (the preview's audit
  ledger). AC_DATA after: 081 = 7, 020 = 11 vouchers (unchanged).
- No SQL Server access, no desktop, no 55470 / tenant default, no repo edits. Cluster 55497 stopped at the end (`pg_ctl stop -m fast`,
  status: no server running).
