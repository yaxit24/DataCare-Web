# Win(2) practical test, days P4-P5, and backup run B4 (26 Dec 2026)

Practical test per [`PRACTICAL-TEST.md`](../../PRACTICAL-TEST.md) (section 2 walk, section 3 shop days) on the live Lite
desktop (NextDm July 2025, company 01, 2023-24) and the lab web; the backup run on an isolated copy of the lab web
database (desktop not used). Asked and numbered on issue #480. Earlier: [P1-P3 and B1-B3](WIN2-PRACTICAL-1.md).

| Run | What | Web build tested |
|---|---|---|
| P4 | shop day "Orders and approval": Sales Order, Order Cancel, delivery sale with old gold, Approval Isu / Rtn, sale of an approval tag, Cash Payment, Bank Received / Payment, Approval Rpt, Order Report, Daily Rate | orders, Order Cancel, delivery sale, Cash Payment on `main` **fc5601d5**; Approval Isu / Rtn, sale of an approval tag and bank on **7a49b950** (#589 + #591) |
| P5 | shop day "Wholesale": Wh Sales (fine, receive, rate cut), Fine Jv Entry, Contra Entry, Bank Received, Ledger Report, Cash Bank, Sales estimate with old gold, U323, rights texts | Wh Sales and Daily Rate on **7c54bba6** (#592); everything after the swap on **eba056ce** (#593 + #594) |
| B4 | 1 GB repeat of B3 after B299 / #591 in a visible Google Chrome (normal profile), copy | **7c54bba6** (#592; contains #591 and #589) |

The results sheet (section 4 of `PRACTICAL-TEST.md`) is filled in this PR for every menu these runs touched.

## Summary

- **Money, stock and tax.** P4: every account day total, the two sides of the books (Dr 223,622 / Cr 223,622.05 on
  both, tax paise), GST rows and stock (P1GLD -3 pcs / -28.000 g) moved the same on both apps. P5: every voucher posted
  the same money, fine (gold and silver), stock and tax; the only unequal accounts (P1 RAMESH, sales) come from one
  desktop-only bill made by mouse (P5-08, record only). No posting needed the "lab build July 2025" note.
- **P4** (fc5601d5 / 7a49b950), P4 passes:
  - P4-01 = **B285** (medium; tag and item rate 0 on Sales and Approval Isu when there is no Daily Rate for today,
    even with the bill date's rate saved). Accepted by the Mac, fixed in #593: the rate fills on **eba056ce**,
    confirmed in P5.
  - P4-02 = **B286** (low-medium; MAIN_STOCK return leg of a sold approval tag TR_TYPE I on the web, S on the
    desktop; SL_DETL slot kept). The Mac checks the source before deciding; no work for Win(2).
  - P4-03 = **U322** (low; Sales Order save opens the preview instead of the Print Menu). Goes to Win(3) C10.
  - **U323** (the empty advance-only order SOR/00014 of the P4 lab incident): rechecked in P5, the order-number box
    behaves the same on both apps and an advance-only order is valid on both. **Closed.**
  - P4-04 (web lab COL_MAST hides DelDate and RtFix on Sales Order): lab data. **Closed:** no migration and no new
    screen; the two columns stay with the server and browser tests and are left out of the days.
  - **B287** is the Mac's own (tag photo needs the Tag Print right on Tag Opening; fixed by the Mac).
  - **U315** (P3-02, address question default): **fixed** on fc5601d5 (focus ends on No, second Enter goes to Tag line 1).
  - SOR-125 answered from the source only (no COL_MAST change): equal on the Lite lab, where Lbr% is hidden.
- **P5** (7c54bba6 / eba056ce), **P5 passes** (Mac, all accepted):
  - P5-01 = **U324** (Wh Sales issue grid columns and Enter stops), P5-02 = **U325** (balance label wording), P5-03 =
    **U326** (rate cut amount shown as a hint), P5-04 = **U327** (bill prints the tag number and "(N)"), P5-06 =
    **U329** (Contra refusal banner stays), P5-07 = **U330** (Cash Bank date typed as digits): all to Win(3) **C11**.
  - P5-05 = **U328**: build difference (July 2025); the March source shows the balance, so the web stays.
  - P5-08: record only, no web change (the web hides the old gold grid on a tax book, SAL-165).
  - #593 checks: old gold with a typed amount PASS (Touch 80.65, Fine 2.420, Rate 5000 on both); emptied Contra and
    Fine Jv removed on both (C9). A blank GST type cannot be stored through either screen: it stays with the server tests.
  - Desktop Crystal print View works since the runtime install (Wh Sales bills previewed). NextImage stays LAB-SETUP.
- **B4** (7c54bba6): all five checks PASS (memory: browser 669 MB peak, about 550 MB steady, against 1,371 MB in B3;
  end-of-download cut; cut while sending; tab and window close delete the upload; audit row of a 306.9 s restore);
  silent drop stops at 120 s; restore identical (161 company tables, 463 photos, four reports). **B299 closed** for
  memory, cuts and the restore. B4-01 = **B288** (low; in a private window the backup over about 0.5 GB fails with
  "check the connection": browser storage refuses at 528 MB) to Win(3) C11. The dashboard's trial-balance request
  answering 403 for admin at every login also goes to C11 (Lite has no Trial Balance menu).
- **Lab setup.** The NextImage database is missing on this laptop and the desktop is the July 2025 build (LAB.md);
  desktop Sales Order View `0x800A5036` in P4 was before the Crystal runtime install. Not used in the sheet against
  the web.

## Lane P4

## P4: practical test, shop day P4 "Orders and approval" + Cash/Bank rest (#575) + U315 + SOR-125 (Win(2), lane P4, 26 Dec 2026)

Desktop: NextDm Lite (Jul 2025 build), company 01, 2023-24 (DB Next23), dates 18/12/2023. Web: http://127.0.0.1:4001, main **fc5601d5**, company 01,
2026-27, dates 18/12/2026. Continues from P1-P3. Helpers `lanes\P4\` (`d.py`, `st.py` guarded desktop; web `*.mjs`). Screens
`evidence\practical\P4-*-desk.png` / `-web.png`. Source `NextDm <FILE>.cs:<line>` = `unified/src/csharp_nextdm/DataCareNext/`.

### URGENT (money, stock or tax wrong)

**None.** Every account day total, the two sides of the books, GST rows and stock moved the same on both apps for day P4 (table under
"Books after the day"). Builds: orders, order cancel, delivery sale, cash/bank on **fc5601d5** (Cash/Bank and the second Approval pair already on the
rebuilt lab **7a49b950**, C5 #589 + B299); Approval Isu / Rtn / sale of an approval tag on **7a49b950** (lead, 26 Dec). Lab desktop = July 2025
NextDm; no posting difference needed the "lab build July 2025" note.

### Lab setup change asked by the lead/Mac (web only)

- 26 Dec: web Books (Company > Books), book **043 Gold URD Purchase**, slot 1 (Account Desc `PURCHASE A/C`): AcCode **PURCHASE -> OLDGOLD** (OLD GOLD
  EXCHANGE), typed in the grid, Save -> `Data Are Saved.`; reloaded: OLDGOLD ([`P4-book043-before-web.png`](../evidence/practical/P4-book043-before-web.png), [`P4-book043-edited-web.png`](../evidence/practical/P4-book043-edited-web.png),
  [`P4-book043-saved-web.png`](../evidence/practical/P4-book043-saved-web.png), [`P4-book043-after-web.png`](../evidence/practical/P4-book043-after-web.png)); BOOK_DETL 043 SR 1 = OLDGOLD by SQL. Book **044 Silver URD Purchase** slot 1 is
  **OLDSLVPR** (PURCHASE OLD SILVER A/C), not PURCHASE: left unchanged ([`P4-book044-before-web.png`](../evidence/practical/P4-book044-before-web.png)). Desktop not touched (043 slot 1 = 00010).
  Side note: the save run logged one 403 console error (a Books side request) with no visible effect.

### Answers asked by the lead

#### U315 recheck (web fc5601d5, 26 Dec 19:29)
Sales SL, party left WALKIN, Customer Name typed `P4 WALKIN NAYAN SHAH`, Enter -> box `Creat New Addres ?` [Yes] [No]. Right after the
Enter the focus sits on Yes for a moment, then moves to **No** (0.5 s later: focused element `BUTTON "No"`, both buttons the same grey
`rgb(240,240,240)`, No has the focus ring) ([`P4-u315-box-web.png`](../evidence/practical/P4-u315-box-web.png)). **Second Enter -> `Tag line 1`** (no address panel) ([`P4-u315-after-web.png`](../evidence/practical/P4-u315-after-web.png)).
So No is chosen = desktop (P3: focus on No, [`P3-b1-hdr-desk.png`](../evidence/practical/P3-b1-hdr-desk.png)). **U315 fixed on fc5601d5.** (A script that presses Enter within ~0.3 s of
the box opening may still hit Yes: not tested.)

#### SOR-125 by source only (no COL_MAST change)
`TR_SALE_ORD.cs` (NextDm) is the Tax% cell (col 28) leave. Columns: 18 ItRate, 20 Lbr%, 22 LbrRate, 23 LbrAmt, 25 Mrp, 28 Tax%, shadows 84 (LbrRate), 86 (Lbr%).
- Tax% <> 0 branch (:7108-7130): LbrAmt / LbrRate worked back from the tax-inclusive total, then `if Lbr% <> 0 and ItRate <> 0: Lbr% = LbrRate x 100 / ItRate`
  ("0.00") **and shadow 86 = Lbr%** (:7129-7130) -> no drift.
- Tax% = 0 and Mrp = 0 branch (:7134-7151): `if ItRate <> 0 and val[20] > 0` -- `val[20]` is the **width of column 20** (Lbr% shown), not the cell --
  `Lbr% = LbrRate x 100 / ItRate` (:7150), **shadow 86 not updated**. The next cell leave runs the Lbr% branch (:6803-6814): Lbr% (0.53) <> shadow 86 and
  ItRate <> 0 -> `LbrRate = Math.Round(ItRate x Lbr% / 100, MsLbrRof)`.
- Worked example, LbrRate 37.32, ItRate 7,000, Tax% blank, **Lbr% column shown**: walk 1 -> Lbr% shows 37.32 x 100 / 7000 = 0.5331 -> **0.53**, LbrRate
  37.32; walk 2 -> **LbrRate = 7000 x 0.53 / 100 = 37.10** (MsLbrRof 2; 37 if 0) and LbrAmt recomputed from 37.10 (G, 10 g: 373.20 -> 371.00);
  walk 3 -> Lbr% 37.10 x 100 / 7000 = 0.53 = shadow: stable. **So yes, it drifts once (37.32 -> 37.10), only when Lbr% is a shown column.**
- With Lbr% hidden (COL_MAST SALE_ORDER `Lbr%` N, company 01 on both apps) the width is 0, the block does not run: no drift on this Lite lab.
- Web `web/packages/core/src/salesOrderLine.ts:259-260` re-shows Lbr% only in the Tax% branch (with `labourPct <> 0`) and refreshes the cache
  (`salesOrderLineCache`, labourPct in CACHED :70) = desktop :7129-7130; the Tax% = 0 re-show is left out **on purpose** (header comment :30
  "Lbr% is not shown again from the labour rate without a Tax% (:7120-7156; SOR-125)"). Web: LbrRate stays 37.32 after any number of walks.
- Result: equal on the Lite lab (column hidden); with a shown Lbr% the desktop drifts to 37.10 and the web keeps 37.32 (recorded web choice). No
  live measurement (COL_MAST not changed, owner answer).


### Results sheet (section 4 lines, day P4; commit in each line)

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Transaction | Sales Order | advance in cash, order number on the customer copy, delivery date | 020/00009 (P1 RAMESH, P1GLD 10 g x 5704 + L 450 = 61,540, adv 10,000 -> raised to 15,000 by edit), 020/00010 (P1 SHREE MAHALAXMI, 5 g, 30,770, adv 5,000); web SOR/00013, SOR/00014 | fc5601d5: PASS money (SL_ORD_DATA/DETL/ADJ, AC_DATA, ROJ_MEL equal; edit 10,000 -> 15,000 rewrites ADJ and AC_DATA on both); DIFF P4-03 (print after save); data: P4-04 (web lab COL_MAST hides DelDate + RtFix -> RATE_FIX Y, no ORD_DEL_DATE) | desktop View `0x800A5036` (LAB-SETUP, Crystal); web OrderBill preview opens at once; lab incident: web order SOR/00014 advance-only (ORDADV 15,000) made by my Enter in the read-only number box, deleted through the screen (`Are You Sure To Delete This Voucher now?`) | P4 PASS |
| Other | Order Cancel | the advance goes back; the order is closed in Order Report | 081/00006 (order 00010, Adj 5,000, Ksar 200, Paid 4,800 cash); web ORC/00008 | fc5601d5: PASS (same Enter path OrdNo -> help -> AcCode -> Ac Name -> It Desc -> OrdAmt -> AdjAmt -> Ksar -> Paid 4,800 -> PaiidAc CASH; AC_DATA 4 legs equal; SL_ORD_ADJ equal; INOUT_TYPE desktop I / web O, VCH_TYPE ODCAN / SADJ: names only) | web Print Menu Original/Duplicate/Triplicate = desktop | P4 PASS |
| Transaction | Sales (order delivered + old gold) | stock out, order advance, old gold, balance due | 026/00022 (P1GLD loose 10 g, 63,386 incl GST 1,846.20; Ord 00009 15,000; URD 043/00005 2 g x 80 % x 6200 = 9,920; cash 38,466); web SL/00031 + URD 043/00009 | fc5601d5: PASS (SL_DATA, SL_DETL, SL_ORD_ADJ `-` 15,000, AC_DATA, TAX_DATA, BILL_OS, MAIN_STOCK, ROJ_MEL OADJ row 15,000 equal); still P3-01 (loose rate blank on the web: P4-01) | Mac check: web old gold posts **OLDGOLD in both AC_DATA and ROJ_MEL_DATA** after the 043 slot fix (P3-07 closed by data); desktop URD form opens on today's date (needed `{END}`+backspace to retype 18/12/2023), web uses the bill date | P4 PASS |
| ExtraTran | Approval Isu | tag leaves stock, shows in Approval Rpt and Tag Stock | 018/00007 (ORG00027, ORG00029, ORG00033), 018/00008 (ORG00029 + loose 5 g); web TUR/00016, TUR/00017 | 7a49b950: PASS rows (APR_DETL, MAIN_STOCK `-` equal: 12.5/12.1 K 450 LbrAmt 5 Oth 1,200 Net 70,223; 7.7 2 pcs 47,386; 5.5/5 30,995); Total Pcs 4 both (blank row not counted); DIFF P4-01 (web tag ItRate 0 until a rate for today exists) | — | P4 PASS |
| ExtraTran | Approval Rtn | tag is back and can be sold; part return asks first | 019/00006 (ORG00029 picked), 019/00007 (import all of 018/00008, saved unwalked); web TRR/00009, TRR/00010 | 7a49b950: PASS: same `All Item In This Voucher Import?`; help pick; **imported Net: row 1 worked out at import (47,386), row 2 blank until the cursor enters it (then 30,770), saved unwalked NET_AMT 0 - identical on both** (Mac focus) | — | P4 PASS |
| Transaction | Sales (tag on approval) | approval return + sale in one bill | 026/00023 (Apr No 00007, import Yes -> 2 rows, row ORG00027 removed with Ctrl+D, ORG00033 sold 31,925); web SL/00032 | 7a49b950: PASS money/stock (AC_DATA, TAX_DATA, MAIN_STOCK - and +, ISU_REC, APR_ISU equal; imported rows' Net equal before and after entering: 70,223 / 30,995); DIFF P4-02 (TR_TYPE of the + leg); D7 Q36 `TAG_NO N` not seen on a second row (desktop saved ORG00033) | removed row: desktop `Please Save This Voucher Then Effect....` + totals stale until a walk; web recalculates at once (still P3-11) | P4 PASS |
| Transaction | Cash Payment | supplier or expense, cash falls | 002/00004 (000219, 5,000), 002/00005 (emptied, saved, no rows); web PAY/00004 | fc5601d5: PASS (grid, locked Vch No on both, Day label, negative -500 accepted silently on both, unknown employee 999 opens the employee help on both, Ac Name typed over saved in CASH_DATA.AC_NAME on both, cash and party balances shown the same: 35,388.00 Cr Amt); still P3-09 (emptied voucher: desktop saves an empty number, web `add at least one line (party + amount)`) | Employee as User: blank on both (CO_SET_NEW EMP_AS_USER N; TR_CASH.cs:2669-2673; desktop ABC login blank, web P1USER blank on all three menus) | P4 PASS |
| Transaction | Bank Received | bank rises; cheque number and date | 005/00004 (000218, chq 112233 HDFC BANK, 10,000); web BKR/00006 | fc5601d5: PASS (Enter order party -> It Desc/remark -> Bank Name -> Chq Ac Name (blank on receipts on both) -> Chq No -> Clearing (= voucher date) -> Amount -> Charges -> Kasar; CASH_DATA, AC_DATA equal) | — | P4 PASS |
| Transaction | Bank Payment | bank falls; cheque number and date | 010/00006 (000219, chq 004518 SBI, 8,000); web BKP/00010 | fc5601d5: PASS (same order; Chq Ac Name filled with the payee on both) | — | P4 PASS |
| Report | Approval Rpt | open and returned pieces | P1 RAMESH | 7a49b950: PASS (Panding: only ORG00027/ORG100061 1 pc 12.500/12.100 Oth 1,200 on both; InOut totals 7 / 38.400 / 37.500 / 1,200 / Out 7 / In 6 / Panding 1 on both; desktop groups one line per tag, web shows a detail and a group line) | desktop Crystal preview opened | P4 PASS |
| Report | Order Report | open, sold and cancelled orders with their advance | from 18/12 | PASS (Order Advance: 00009 61,540 / 15,000, 00010 30,770 / 5,000 = web 00013 / 00014; Order Adjust: both 15,000/15,000/0 and 5,000/5,000/0) | — | P4 PASS |
| Report | Ledger / Stock / Tag Stock / two sides | after the day | by SQL | PASS by SQL (table below); report screens of Ledger / Stock / Tag Stock not opened on either app (time) | — | P4 |
| Other | Daily Rate | the new rate fills on Sales, Order and Tag prices the same day | 18/12 saved on both | PASS save (P1-04 red date text no longer shown on fc5601d5); fill: P4-01 | — | P4 |

#### Books after the day (AC_DATA of 18/12, all P4 vouchers; desktop = web, codes mapped)

| account | Dr | Cr |
|---|---|---|
| cash 00001 / CASH | 90,391 | 9,800 |
| sales 00003 / SALES | 0 | 92,535 |
| GST 00085 / GST | 0 | 2,776.05 |
| old gold 00010 / OLDGOLD | 9,920 | 0 |
| bank 00075 / BANK | 10,000 | 8,000 |
| kasar 00042 / KASAR | 0 | 200 |
| P1 RAMESH 000218 / 100235 | 95,311 | 105,311 |
| P1 SONI 000219 / 100236 | 13,000 | 0 |
| P1 SHREE MAHALAXMI 000221 / 100238 | 5,000 | 5,000 |
| total | 223,622 | 223,622.05 (0.05 = paise of the two bills' tax, equal on both) |

Stock P1GLD on 18/12: -3 pcs / -28.000 g / -27.100 net on both. Tags in the tray afterwards: ORG00029 / ORG100063 only (ORG00027 / ORG100061 out on
approval) on both. Party P1 RAMESH closes at 25,000 Dr after the delivery on both screens (advance adjust posts no ledger leg; day book row OADJ /
ORDADV 15,000 on both).

### Findings

#### P4-01 [B] Approval Isu / Sales: the tag and item rate stay 0 on the web when no Daily Rate exists for today, even with the bill date's rate saved
- Severity: medium (approval value and a bill priced 0 if the operator does not notice). Still reproduces P3-01, wider than P3 wrote.
- Scenario: Daily Rate saved for 18/12 on both apps (desktop 18/12/2023, web 18/12/2026; GO 57,040). Approval Isu, party P1 RAMESH, tags
  ORG00027/29/33 (web ORG100061/63/67); Sales loose P1GLD on 18/12.
- Desktop: ItRate **5704.00** on every tag row (ItAmt 69,018 / 43,921 / 28,520) and on the sale's loose line ([`P4-ai-w4-desk.png`](../evidence/practical/P4-ai-w4-desk.png), [`P4-sl-w2-desk.png`](../evidence/practical/P4-sl-w2-desk.png)).
  The approval loose line stays 0.00 on the desktop too (equal).
- Web (7a49b950 / fc5601d5): ItRate **0**, ItAmt 0, NetAmt = labour only (1,205 / 3,465 / 2,475) ([`P4-ai-norate-web.png`](../evidence/practical/P4-ai-norate-web.png)); after saving a Daily Rate
  for **today 26/12/2026** the same tags fill 5704 ([`P4-ai-rows-web.png`](../evidence/practical/P4-ai-rows-web.png)). Cause: `saleItemPick.ts:52-70` / `saleTagScan.ts:32-46` use the bill-date
  rate only when `loaded` = a RATE_MAST row exists for today; desktop needs `DC_Main.RtView != null` (TR_SALE.cs:12719), which a Daily Rate save in
  the session sets for any date (`MS_RATE.cs:2005`) besides the company open (`MS_OPNCOMP.cs:1371-1390`).
- Plan row text: "Rate fill (Sales, Approval Isu): web needs a RATE_MAST row for today before it uses the bill date's rate; desktop uses the bill date's
  rate once any Daily Rate was saved in the session (MS_RATE.cs:2005). Decide: treat a saved rate on the bill date as loaded."

#### P4-02 [B] Sales of a tag on approval: the approval-return leg in MAIN_STOCK is TR_TYPE I on the web, S on the desktop
- Severity: low-medium (stock quantities equal; a report that splits by TR_TYPE would put the + leg under inward instead of sales).
- Scenario: Sales, Apr No 00007 / TUR 00016, `All Approval Tag In This Voucher Import?` Yes, remove the ORG00027 / ORG100061 row (Ctrl+D, Yes), cash, save.
- Desktop 026/00023: MAIN_STOCK SR 1 `-` TR_TYPE **S** and SR 7 `+` TR_TYPE **S**, TAG_NO ORG00033 (`P4-026-00023-rows-desk.txt`); SL_DETL SR_NO 2 /
  OLD_SRNO 3 (the removed row keeps its slot).
- Web SL/00032: MAIN_STOCK SR 3 `-` TR_TYPE S and SR 5 `+` TR_TYPE **I**; SL_DETL SR_NO 1 / OLD_SRNO 1 (`P4-SL-00032-rows-web.txt`).
- Plan row text: "Sale of an approval tag: MAIN_STOCK + leg TR_TYPE I on the web, S on the desktop (026/00023); check the Stock Report columns."
- Note for D7 Q36: with two imported rows the desktop saved TAG_NO **ORG00033** for the sold row (row 2); D7 saw `N` for a single imported row 1.
  The screen showed row 1's TagNo empty and row 2's filled ([`P4-sa-w6-desk.png`](../evidence/practical/P4-sa-w6-desk.png)). Web keeps the tag number on every row.

#### P4-03 [U] Sales Order save: the web opens the OrderBill preview at once; the desktop shows the Print Menu
- Severity: low. Desktop after Save: Print Menu `Original` (ticked) / `Duplicate` / `Triplicate`, `View` `Print` `Exit` ([`P4-so-saved-desk.png`](../evidence/practical/P4-so-saved-desk.png)).
  Web fc5601d5: banner `Sales order #13 saved - total Rs61,540` and an `OrderBill` preview with Print/Close ([`P4-o1-saved-web.png`](../evidence/practical/P4-o1-saved-web.png)); an advance-only
  order opens `OrderVch` ([`P4-o1-adv2-saved-web.png`](../evidence/practical/P4-o1-adv2-saved-web.png), report choice = desktop TR_SALE_ORD.cs:9813). Order Cancel and Approval on the web show the
  Print Menu like the desktop.
- Plan row text: "Sales Order save: show the Print Menu (Original/Duplicate/Triplicate, View/Print/Exit) as Order Cancel does, not the preview."

#### P4-04 [data] Web lab COL_MAST SALE_ORDER hides DelDate and RtFix; the desktop shows both
- Not code: web tenant COL_MAST company 01 `SALE_ORDER` has `DelDate N` and `RtFix N`; desktop company 01 has no such rows (shown). Effect: the web row
  has no DelDate cell (ORD_DEL_DATE empty) and saves RATE_FIX **Y** because RtFix is hidden and ItRate <> 0 - the desktop rule (TR_SALE_ORD.cs:9235-9245);
  desktop saved RATE_FIX N and ORD_DEL_DATE 25/12/2023. Mac: align the lab COL_MAST before comparing orders (a fixed-rate order prices the delivery differently).

#### Smaller observations (no plan row proposed)
- Sales Order Enter path equal: Party -> TagNo -> ItCode -> Design -> Size -> **Remark box** -> Pcs -> GrWt -> stone grid -> LsWt -> NetWt -> (RtFix) ->
  ItRate -> ItAmt -> LType -> LbrRate -> LbrAmt -> OthAmt -> (DelDate) -> TotAmt -> Tax% -> next row; Esc -> Tax -> Upi/Cash -> Cheque -> Card -> Old Gold
  -> Old Silver -> Scheme -> Tot Adv -> Employee (blank Enter opens the employee help on the desktop). Desktop Total Pcs counts the blank row 2 (2 for one
  line, [`P4-so-w14-desk.png`](../evidence/practical/P4-so-w14-desk.png)); web shows 1. The desktop order help in Sales lists **all parties' pending orders with the first row selected** (Q1 RAMESH),
  typed number ignored ([`P4-sl-ord1-desk.png`](../evidence/practical/P4-sl-ord1-desk.png)); web filters to the typed number. Desktop order reload shows the tax name blank and the weekday
  `Monday` (entry showed `Saturday`); web Day label also stays `Saturday` for 18/12/2026 on new vouchers (both quirks).
- Web Sales Order Voucher No is read-only; `Load order` with a typed number did not load (focus to date); `<` / `>` load. Desktop loads with `<`.
- Web Cash/Bank: Enter after Employee lands on the `<` (Previous voucher) button; desktop on Save.
- Web emptied cash voucher: `This Row Record will Removed permantley ?` + `Please Save This Voucher Then Effect....` (desktop texts), then the English
  `add at least one line (party + amount)` (still P3-09).
- Approval Rtn issue help: desktop listed only the open issue of the lab; web lists every lane's open issue (data). Typing in the web help does not
  filter (arrows needed); desktop help is also arrow-driven.
- U315 and SOR-125: see above.
- LAB-SETUP (suspected): desktop Sales Order View `Unhandled exception ... HRESULT: 0x800A5036` (Continue), Crystal runtime ([`P4-so-view-desk.png`](../evidence/practical/P4-so-view-desk.png)).
  Approval Rpt and Order Report previews opened. Desktop approval import into a sale froze the window ~15 s (`Not Responding`), then recovered.

### Lab incidents
- 26 Dec 18:53 web: Enter in the read-only Sales Order number box (meant to load 00013) went on and Save posted SOR/00014 for ORDADV, advance 15,000,
  no lines. Deleted through the screen 18:55 ([`P4-so-del-ask-web.png`](../evidence/practical/P4-so-del-ask-web.png), DELETE 200). The next order reused 00014 (P1 SHREE MAHALAXMI).
- Desktop typing of `(MUNIM RAJU)` lost the brackets (pywinauto send_keys), saved `P1 SONI SUPPLIERS MUNIMRAJU`; web kept the brackets. Tool, not app.
- Web Daily Rate for today 26/12/2026 saved (gold 62,000 / silver 75,000) to let the web fill rates (P4-01); the web Live Rate banner now shows 26/12.

### Timings (web; my waits included where noted)
Page open to network idle 0.9-1.7 s after subtracting my fixed 1.2 s wait (Sales Order, Order Cancel, Approval, Cash/Bank, reports) = **over 1 s** for
most; party typed -> picked about 0.6 s; tag pick on Approval Isu about 0.65 s; order help -> Order Amt about 1.1 s; Sales save 0.2-0.3 s (response);
order/approval/cash saves under 1.6 s including a 1.5 s wait; reports about 1 s after the button. Desktop: forms opened within the 2.5 s pause; tag
pick immediate; the approval import into a sale froze ~15 s once.

### Data created
Desktop (Next23, 18/12/2023): RATE_MAST 18/12/2023; Sales Order 020/00009 (P4O1, edited adv 15,000), 020/00010 (P4O2); Order Cancel 081/00006;
Sales 026/00022 (+ URD 043/00005), 026/00023; Approval Isu 018/00007, 018/00008; Approval Rtn 019/00006, 019/00007 (a first 019/00007 walk was
cancelled, not saved); Cash Payment 002/00004, 002/00005 (empty); Bank Received 005/00004; Bank Payment 010/00006.
Web (tenant default, 01): RATE_MAST 18/12/2026 and 26/12/2026; Books 043 slot 1 OLDGOLD; Sales Order SOR/00013 (edited adv 15,000), SOR/00014 (a
first SOR/00014 advance-only deleted); Order Cancel ORC/00008; Sales SL/00031 (+ URD 043/00009), SL/00032; Approval Isu TUR/00016, TUR/00017;
Approval Rtn TRR/00009, TRR/00010; Payment PAY/00004; Bank Received BKR/00006; Bank Payment BKP/00010.
Still open on both: ORG00027 / ORG100061 on approval to P1 RAMESH.

### Coverage
Done on both apps through the screens: Daily Rate, Sales Order (new, edit/raise advance, reopen), Order Cancel with kasar, Sales with order advance +
old gold URD, Approval Isu (tags + loose), Approval Rtn (pick, import-all walked and unwalked), Sales of an approval tag (import, remove row),
Cash Payment / Bank Received / Bank Payment (grid, locked number, typed-over name, negative, unknown employee, emptied voucher, P1USER employee on the
web), Approval Rpt (Panding, InOut), Order Report (Advance, Adjust), U315, rows by SQL. Not done: Ledger / Stock / Tag Stock / Cash Bank report
screens (SQL only), desktop login as a User (needs a restart), prints on paper, F1/Ctrl+D matrix per box, edit/delete after dependants of the orders.
Desktop left on company 01 2023-24 main window ([`P4-final-main-desk.png`](../evidence/practical/P4-final-main-desk.png)); lock released.

#### Evidence for the imported approval return Net (Mac focus, 7a49b950)
Desktop 019 import of 018/00008: after import row 1 NetAmt 47,386.0, row 2 blank, total 47,386 ([`P4-ar2-imported-right-desk.png`](../evidence/practical/P4-ar2-imported-right-desk.png)); after walking row 2:
30,770.0, total 78,156 ([`P4-ar2-row2-walked-desk.png`](../evidence/practical/P4-ar2-row2-walked-desk.png)); saved unwalked 019/00007: APR_DETL SR 2 NET_AMT 0. Web TRR import of TUR/00017: row 1
47,386, row 2 blank ([`P4-ar2-afterisu-web.png`](../evidence/practical/P4-ar2-afterisu-web.png)), after entering row 2 30,770 ([`P4-ar2-walked-web.png`](../evidence/practical/P4-ar2-walked-web.png)); saved unwalked TRR/00010: SR 2 NET_AMT 0.00.
Sales import (026/00023 vs SL/00032): both rows already carried their Net at import (70,223 / 30,995) on both apps and did not change when entered.
No "You Have No Rights....." box met (all P4 steps as admin; P1USER only opened the three cash/bank screens, no refusal).

## Lane P5

## P5: practical test, shop day P5 "Wholesale" + Contra (C2) + rights texts + #593 checks (Win(2), lane P5, 26 Dec 2026)

Desktop: NextDm Lite (Jul 2025 build), company 01, 2023-24 (DB Next23), dates 19/12/2023. Web: http://127.0.0.1:4001, company 01, 2026-27,
dates 19/12/2026. **Builds:** Wh Sales W1/W2 and the web Daily Rate on **7c54bba6**; the lead swapped the lab at my stopping point (21:00, flag
`lanes\P5\swap.flag`) to **eba056ce** (#593 + C9 #594): everything after that (Fine Jv, Contra, Bank Received, reports, OG estimate, emptied
vouchers, U323, rights) is on **eba056ce**. Continues from P1-P4 (P1 WHOLESALE TRADERS 000220 / 100237, P1 SONI SUPPLIERS 000219 / 100236,
P1 RAMESH 000218 / 100235, item P1GLD, P1USER). Helpers `lanes\P5\` (`d.py`, `st.py` guarded desktop; `run.mjs` keyboard walker + step files
`w1s.txt`, `w2.txt`, `fjv.txt`, `fjvs.txt`, `con1.txt`, `cempty*.txt`, `fempty*.txt`; `cb.mjs`, `og.mjs`, `u323*.mjs`, `rep*.mjs`, `rights.mjs`;
`dump.py`, `bal.py`). Screens `evidence\practical\P5-*-desk.png` / `-web.png`, row dumps `P5-*-rows-desk.txt` / `-web.txt`. Source
`NextDm <FILE>.cs:<line>` = `unified/src/csharp_nextdm/DataCareNext/`. Desktop locks 20:17-20:41, 20:54-21:03, 21:15-21:28, 21:38-21:43 (LANE=P5),
each released; desktop left on company 01 2023-24 main window ([`P5-main-after3-desk.png`](../evidence/practical/P5-main-after3-desk.png)).

**Lab setup note:** the SAP Crystal runtime is installed now: desktop print **View works** (Wh Sales 034/00006 and 00007 previewed,
[`P5-w1-view-desk.png`](../evidence/practical/P5-w1-view-desk.png), [`P5-w2-view-desk.png`](../evidence/practical/P5-w2-view-desk.png)). The earlier LAB-SETUP Crystal rows (0x800A5023 / 0x800A5036) can be re-checked. Still LAB-SETUP:
`Cannot open database "NextImage"` (Continue) when a Gold Tax Invoice is reopened ([`P5-del-load2-desk.png`](../evidence/practical/P5-del-load2-desk.png)).

### URGENT (money, fine, stock or tax wrong)

**None.** Every voucher of day P5 posted the same money, fine (gold and silver), stock and tax on both apps (rows below). Day movement
(AC_DATA 19/12, `P5-bal-day.txt`): P1 WHOLESALE money 0 / gold -16.226 / silver -1.000 on both; P1 SONI 0 / -2.000 / +1.000 on both; cash -7,000
and bank +26,100 on both. The only unequal accounts (P1 RAMESH, sales) come from one desktop-only bill 026/00024 made by a mouse path the web
deliberately does not offer (P5-08, not a posting fault). No "lab build July 2025" note was needed.

### Results sheet (section 4 lines, day P5)

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Transaction | Wh Sales | fine out, fine in, rate cut, balance in money and fine | 034/00006 (tag ORG00029 touch 92 + West 1 = 7.161; loose P1GLD 20.5 g touch 92 + West 1 = 19.065 with stone SN 2 pcs 0.5 g x 1000 = OthAmt 500; Os Fine 26.226, Net 500), 034/00007 (receive 999 5 g touch 100 = 5.000; rate cut Ac Fine Cr 3.000 x 1gm Rate 6200 = Ac Amt Dr 18,600); web WHS/00020, WHS/00021 | 7c54bba6: PASS money/fine/stock (RATE_CUT_DATA, RATE_CUT_ISU/REC, SL_IDTL, MAIN_STOCK, AC_DATA, ROJ_MEL equal, accounts mapped 00077/OTHCHRG, 00041/LBRINC, 00003/SALES, PURCHASE); fine, Tot Fine Dr/Cr, Os Fine, Net Amt and the closing labels (500 Dr Amt / 38.571 Dr Gold; 19,100 Dr / 30.571 Dr) equal at every step; tag labour 3,465 shown at pick and blanked by the walk on the desktop, 0 at once on the web (recorded B248); DIFF P5-01 (Enter stops / shown columns), P5-02 (balance label wording), P5-03 (Ac Amt Dr shown as "derived"), P5-04 (print item text) | desktop Print Menu after save + Crystal View (Wh Sales bill, opening/closing gold); web bill opens in the page (WHS-404 recorded); reopen by `<` equal on desktop; party help: blank Enter + typed `P1 WHO` filters to the party on both | P5 PASS |
| ExtraTran | Fine Jv Entry | fine balance of both parties; Ledger Report in fine | 078/00005 gold (DR P1 SONI 2.000; CR P1 WHOLESALE 1.500 + 0.500), 078/00006 silver (DR P1 WHOLESALE 1.000; CR P1 SONI 1.000); web FJV/00007, FJV/00008 | eba056ce: PASS rows (4 + 2 AC_DATA rows, signs, IT_TYPE G/S equal); one row DR at open, later rows CR, locked number, Day box, zero own-side fine keeps the cursor, equal rows merged on reopen (2 rows: 000220 2.000) and label on reopen `22388.00 : Cr Amt` on both; DIFF P5-05 (label during entry) | emptied saved voucher removed on both (C9, below); Print Menu after save on desktop, voucher shown in page on web (FJV-088 recorded) | P5 PASS |
| Transaction | Contra Entry | cash to bank and back; both books agree | 017/00006 (bank Dr 10,000 / cash Cr), 017/00007 (cash Dr 3,000 / bank Cr); web CON/00008, CON/00009 | eba056ce: PASS (AC_DATA equal; Cash Bank report rows equal); same refusal `You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....`; DIFF P5-05 (label), P5-06 (stale refusal banner) | emptied voucher removed on both (below); print after save as recorded (CON-095) | P5 PASS |
| Transaction | Bank Received | bank rises; cheque number and date | 005/00005 (P1 WHOLESALE 19,100, chq 556677 HDFC BANK, clearing 19/12); web BKR/00007 | eba056ce: PASS (CASH_DATA, AC_DATA equal; party label 19,100 Dr Amt and bank balance label shown on the desktop) | — | P5 PASS |
| Report | Ledger Report | every voucher of the day, running balance, money and fine | P1 list + P1 WHOLESALE detail | eba056ce: PASS (list: P1 WHOLESALE money 0, Dr Gold 28.571, Dr Silver 1.00; P1 SONI Cr 22,388, Cr Gold 0.500, Cr Silver 1.00 on both; detail: the same 9 rows, Bal Amt -500 Dr ... -19,100 Dr, Bal Gold -12.345 ... -28.571 Dr, totals 19,100/19,100 and 10.000/38.571 on both) ([`P5-ledr-p1-desk.png`](../evidence/practical/P5-ledr-p1-desk.png), [`P5-ledr-whs-desk.png`](../evidence/practical/P5-ledr-whs-desk.png), [`P5-ledr-p1-web.png`](../evidence/practical/P5-ledr-p1-web.png), [`P5-ledr-whs-web.png`](../evidence/practical/P5-ledr-whs-web.png)) | web adds silver balance and Remark columns in view (desktop scrolls) | P5 PASS |
| Report | Cash Bank | closing cash equals the money counted in the drawer | cash 19/12 | eba056ce: PASS movement (Contra 10,000 Cr, 3,000 Dr; opening differs by lab data) ([`P5-cb-cash-desk.png`](../evidence/practical/P5-cb-cash-desk.png), [`P5-cb-cash-web.png`](../evidence/practical/P5-cb-cash-web.png)); DIFF P5-07 (digits typed in the web date) | — | P5 |
| Report | Stock Report / Tag Stock | opening + in - out = closing; tags in the tray | by SQL | PASS by SQL: ORG00029 / ORG100063 left the tray on both; P1GLD -2 pcs -28.2 g (W1) and -1 pc -5 g (estimate); 999 +5 g (W2); OG +3 g touch 80.65 fine 2.42 on both; report screens not opened (time) | — | P5 |
| Transaction | Sales (Estimate, OG typed amount) | old gold, balance due | 032/00003 (P1 RAMESH, P1GLD 5 g x 5704 + L 500 = 31,020; OG 3 g, RTyp N, NetAmt 15,000 typed); web 032/00003 | eba056ce: PASS (#593): Touch **80.65**, Fine **2.420**, Rate **5000** on both (desktop TR_SALE.cs:7911-7918: 15000 / 6200 / 3 x 100); Old Gold Amt 15,000, Os 16,020; SL_PR_DETL, AC_DATA (old gold 00010 / OLDGOLD), MAIN_STOCK equal; loose rate 5704 filled on the web for 19/12 (P3-01 / P4-01 fixed on eba056ce) | P5-08 (desktop T-book grid by mouse) | P5 PASS |
| Transaction | Sales (blank GST type) | local GST | — | NOT RUN: neither app's party screen can save a blank GST type (desktop `MS_ACCT.cs:7801-7807` writes L or I; web Gst Type list `[L]Local,[I]Inter state`); no party or bill with a blank type exists in either lab company. Source only: web `saleRead.ts` now treats only `I` as inter-state (= desktop) | needs an imported/old-data party on a copy (Mac) | — |
| Other | Daily Rate | the new rate fills on Sales the same day | 19/12/2023 (62,000 / 75,000) | PASS save (`Data Are Saved.` on both; web 7c54bba6); fill on Sales PASS on eba056ce | — | P5 |
| Transaction | Sales Order (U323) | — | 020 new 00011 | eba056ce: SAME (below) | — | — |
| Company | User Create (rights text) | — | — | P1USER on the web: `You Have No Rights.....` (desktop wording) on User Create; Company, Books, Wh Sales, Fine Jv, Contra open for a User (Lite has no rights grid) | — | — |

#### C9 / #593 checks on eba056ce (lead)
- **Emptied Contra:** desktop 017/00008 (bank/cash 100) reopened, Ctrl+D on both rows (`This Row Record will Removed permantley ?` Yes ->
  `Please Save This Voucher Then Effect....` twice), Save -> Print Menu, no AC_DATA left, next number 00008 again. Web CON/00010, same keys: the same
  two texts (browser confirm/alert), `Update #00010` -> `Voucher #10 was saved without rows and is deleted`, no AC_DATA, number reused. **PASS** (P5-09 wording).
- **Emptied Fine Jv:** desktop 078/00007 (0.1 g) same keys -> removed, next number 00007; web FJV/00009 -> removed (`Voucher #9 was saved without rows and
  is deleted`). **PASS**.
- **OG typed amount:** PASS (results sheet). **Blank GST type:** not runnable through screens (results sheet).

#### U323 (Sales Order number box), desktop and web eba056ce
- Desktop ([`P5-u323-open-desk.png`](../evidence/practical/P5-u323-open-desk.png), [`P5-u323-enter-desk.png`](../evidence/practical/P5-u323-enter-desk.png), [`P5-u323-dbl-desk.png`](../evidence/practical/P5-u323-dbl-desk.png)): Tran 1 > Sales Order opens new **00011**, cursor in Vch No.
  Typing `00009` changes nothing (box locked); **Enter goes to Vch Date** (26/12/2026), nothing else filled; party box shows the order account 00020.
  A **double click** on Vch No unlocks it; Ctrl+A, `00009`, Enter **loads order 00009** (18/12/2023, P1 RAMESH, 61,540, adv 15,000). Cancel, Exit:
  nothing saved.
- Web ([`P5-u323-open-web.png`](../evidence/practical/P5-u323-open-web.png), [`P5-u323-enter-web.png`](../evidence/practical/P5-u323-enter-web.png), [`P5-u323-dbl-web.png`](../evidence/practical/P5-u323-dbl-web.png)): new order **00015**, focus in the number box (read-only); typing
  `00013` changes nothing; Enter -> Order date, Enter -> Ref No, Enter -> Customer account (ORDADV = the desktop's 00020). After `<` (opened order)
  the typed number goes nowhere. A **double click** unlocks the box; `00013` + Enter **loads order 00013** (18/12/2026, 100235). Cancel: nothing saved.
- Result: **same behaviour** on eba056ce. P4's empty advance-only order came from pressing on through a new order to Save, not from the number box:
  an order with only an advance is a valid order on both apps (P4: OrderVch print, TR_SALE_ORD.cs:9813).

#### Lead extra (1): web Sales Order columns DelDate / RtFix
**BLOCKED:** the only web column screen is Masters > `Styles / Columns` (`/masters/styles`), and on this lab it answers
`This screen is not part of the Lite edition.` ([`P5-cols-open-web.png`](../evidence/practical/P5-cols-open-web.png)). No Sales Order screen offers a column setting. Nothing changed (no SQL).
The lab mismatch stays as P4-04 (web COL_MAST SALE_ORDER DelDate N, RtFix N; desktop has no rows).

### Findings

#### P5-01 [U] Wh Sales grid: the web shows and stops in PsWt, FixWst% and Rate per; the lab desktop shows ItName, HuId and NetFine instead
- Severity: low-medium (a trained operator's Enter count per row differs: three extra stops per issue row on the web).
- Scenario: Wh Sales, party P1 WHOLESALE TRADERS, tag ORG00029 / ORG100063, Enter along the row.
- Desktop ([`P5-w1-tag-desk.png`](../evidence/practical/P5-w1-tag-desk.png), [`P5-w1-tagwalk-desk.png`](../evidence/practical/P5-w1-tagwalk-desk.png)): columns TagNo, ItCode, ItName, HuId (P2HU03), Pcs, GrWt, OthWt, NetWt, Touch, West%, Fine,
  NetFine, ItRate, ItAmt, OthAmt, NetAmt. Enter: TagNo -> ItCode -> ItName -> HuId -> Pcs -> GrWt -> item detail ItCode -> OthWt -> NetWt -> Touch ->
  West% -> Fine -> ItRate -> ItAmt -> OthAmt -> NetAmt -> (2 hidden) -> next row.
- Web ([`P5-w1-tag-web.png`](../evidence/practical/P5-w1-tag-web.png)): TagNo, ItCode, Pcs, PsWt, GrWt, OthWt, NetWt, Touch, West%, FixWst%, Fine, ItRate, Per, ItAmt, OthAmt, NetAmt. Enter:
  TagNo -> ItCode -> Pcs -> **PsWt** -> GrWt -> detail -> OthWt -> NetWt -> Touch -> West% -> **FixWst%** -> Fine -> ItRate -> **Rate per** -> ItAmt ->
  OthAmt -> next row (no ItName / HuId / NetFine; HuId under "All columns").
- Cause partly data: COL_MAST WH_ISU company 01 has `NetFine N` on the web, no row on the desktop (shown). PsWt and FixWst% have no row on either app:
  the July 2025 desktop shows neither, the ledger says both are shown by default (WHS-092, WHS-102; widths at `TR_WH_SALE.cs:8037-8039`, `:8082-8084`
  are not readable in the decompiled source). Lab build July 2025 vs March 2026 source: Mac to check which build shows them.
- Plan row text: "Wh Sales issue grid on Lite: the lab desktop (July 2025) shows ItName, HuId, NetFine and no PsWt / FixWst%; the web shows PsWt, FixWst% and Rate per and stops in them on Enter. Check the March 2026 widths and the template COL_MAST; align NetFine (web lab N)."

#### P5-02 [U] Wh Sales balance label: web joins money and fine into one line and calls gold "Fine"
- Severity: low. Desktop shows two lines beside the grids and under Vch Desc: `: Amt` (blank when 0) and `12.345 : Dr Gold` ([`P5-w1-party2-desk.png`](../evidence/practical/P5-w1-party2-desk.png)).
  Web shows `Op : Amt 12.345 : Dr Fine · Cl : Amt 20.045 : Dr Fine` ([`P5-w1-tag-web.png`](../evidence/practical/P5-w1-tag-web.png)): with a zero amount the fine figure stands after "Amt",
  reading as an amount of 12.345. With money it reads `Op 500.00 : Dr Amt 38.571 : Dr Fine` ([`P5-w2-ratecut-web.png`](../evidence/practical/P5-w2-ratecut-web.png)). Figures equal.
- Plan row text: "Wh Sales balance labels: keep money and gold apart as the desktop (`: Amt` blank when 0; `12.345 : Dr Gold`), not `Amt 12.345 : Dr Fine`."

#### P5-03 [U] Wh Sales rate cut: Ac Amt Dr is shown as a grey "18600.00 (derived)" hint instead of a filled box
- Severity: low. Desktop: after 1gm Rate 6200 the box Ac Amt Dr is filled with `18600.00` ([`P5-w2-ratecut-desk.png`](../evidence/practical/P5-w2-ratecut-desk.png), `TR_WH_SALE.cs:15378-15417`).
  Web: the box stays empty with placeholder 18600.00 and `= 18600.00 (derived)` beside it ([`P5-w2-ratecut-web.png`](../evidence/practical/P5-w2-ratecut-web.png)); saved DR_AMT 18,600 on both.
- Plan row text: "Wh Sales rate cut: write the worked-out Ac Amt Dr / Ac Fine Cr into the box as the desktop does (TR_WH_SALE.cs:15378-15459)."

#### P5-04 [U] Wh Sales bill print: the web adds the tag number and "(N)" to the item name and a Bill Type row
- Severity: low. Desktop WhSalesBill ([`P5-w1-view-desk.png`](../evidence/practical/P5-w1-view-desk.png)): rows `P1 GOLD CHAIN` / `P1 GOLD CHAIN`, header Vch Date, Vch No, Ref No, ORIGINAL.
  Web ([`P5-w1-saved-web.png`](../evidence/practical/P5-w1-saved-web.png)): `P1 GOLD CHAIN (ORG100063)` and `P1 GOLD CHAIN (N)` (the loose-row marker TAG_NO 'N' printed) and a `Bill Type ESTIMATE` row.
- Plan row text: "Wh Sales print: do not print the loose marker '(N)' after the item name; tag number and Bill Type row are not on the desktop layout."

#### P5-05 [U] Fine Jv / Contra balance label during entry: the lab desktop shows no figure, the web shows the balance
- Severity: low (no posting). Desktop: while walking with Enter the label stays `: Fine` / `: Amt` for every account (P1 SONI gold 2.500, wholesaler
  30.571, cash 97,235) ([`P5-fjv-r1b-desk.png`](../evidence/practical/P5-fjv-r1b-desk.png), [`P5-contra1-typed-desk.png`](../evidence/practical/P5-contra1-typed-desk.png)); on reopen it shows `22388.00 : Cr Amt`. Web: `30.571 : Dr Fine`,
  `219797.00 : Dr Amt` during entry ([`P5-fjv-typed-web.png`](../evidence/practical/P5-fjv-typed-web.png)), reopen equal. Source `TR_CONTRA.cs:1975-2023` (MsAcBal at voucher date + time) says the
  desktop should show the figure: lab build July 2025 behaviour, NOT-PROVEN. **No web change proposed**; Mac to check the July build.

#### P5-06 [U] Contra: the refusal banner stays after the voucher is corrected and saved
- Severity: low. Web (eba056ce): Save with one row -> red banner `You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....`; row 2
  typed, Save posts CON/00008, the old banner text still shows until the page changes ([`P5-contra1-typed-web.png`](../evidence/practical/P5-contra1-typed-web.png)). Desktop: modal box, OK, cursor
  on the Print button ([`P5-contra-unequal-desk.png`](../evidence/practical/P5-contra-unequal-desk.png)).
- Plan row text: "Contra/Fine Jv: clear the refusal text when the voucher is changed or saved."

#### P5-07 [U] Cash Bank report: digits typed into From Date (19122026) give "From Date must not be after To Date"
- Severity: low (seen once). Web /reports/cash-book opens with focus in From Date; `19122026` Enter `19122026` Enter -> `From Date must not be after To
  Date.` and today's rows; with `19/12/2026` typed it works ([`P5-cb-cash-web.png`](../evidence/practical/P5-cb-cash-web.png)). Desktop masked box takes `19122023` ([`P5-cb-cash-desk.png`](../evidence/practical/P5-cb-cash-desk.png)).
- Plan row text: "Report date boxes: accept digits only (ddmmyyyy) as the desktop mask does."

#### P5-08 [record] Sales Gold Tax Invoice: the desktop old gold grid can be reached by mouse; it posts but the totals do not show it
- Desktop 026/00024 (P1 RAMESH, P1GLD 5 g 31,020 + GST 930.60; click into the old gold grid, OG 3 g, RTyp N, NetAmt 15,000): Touch 80.65 / Fine 2.420
  / Rate 5000 worked out, but **Old Gold Amt stays blank and Os 31,951**; saved SL_PR_DETL OG row, AC_DATA party Cr 15,000 / 00010 Dr 15,000,
  MAIN_STOCK OG +3 g, **BILL_OS_DATA 31,951** ([`P5-og-amt-desk.png`](../evidence/practical/P5-og-amt-desk.png), `P5-og-rows-desk.txt`). Keyboard Enter skips the row. The web hides this grid on
  a T book (SAL-165, owner decision 2B): no web change. Left on the desktop (a delete there hits the NextImage error, D1 lesson); it is the only
  cause of the P1 RAMESH / sales day difference.

#### Smaller observations (no plan row proposed)
- Wh Sales stone detail: web fills Weight = Pcs x KrWt (2 x 0.25 = 0.500) at once; on the desktop the Weight stayed 0.000 after KrWt and I typed 0.5
  (my arrow keys may have landed in another cell; not settled). Saved SL_IDTL equal (KR_WT 0.5, IT_GWT 0.5, 1000, 500).
- Web Sales: Total Pcs counts the blank row (2 for one line) still (P3-03) ([`P5-og-line-web.png`](../evidence/practical/P5-og-line-web.png)).
- Desktop Wh Sales after Save resets the date to today; reopened voucher shows the true weekday (Tuesday), a new one today's (Saturday) - both quirks.
- Web Fine Jv shows extra Year and Location boxes and a disabled Save at open; desktop Save enabled.
- Desktop Ledger Report list totals Dr 36,79,793.92 / Cr 36,66,291.89 are unequal on the lab desktop (lab data before P5; web 47,79,385.66 /
  47,67,383.65): both sides of the books are not equal on either lab copy; not caused by P5 (every P5 voucher balances).
- Web party help in Wh Sales: text typed in the Party box + Enter opens the unfiltered list on the first row (Enter took 20C2 PUNE in a dry run, not
  saved); typing inside the opened help filters on both apps (P3 saw the same on both).

### Timings
Web (my fixed waits included): page open to settled 2.4-3.2 s incl. 1.2 s = **1.2-2.0 s (over 1 s)**; party pick in help ~0.8 s; Wh Sales save
response < 0.2 s (button to banner 1.29-1.35 s incl. 1.2 s wait); Fine Jv / Contra saves similar; Bank Received save 1.57 s incl. 1.5 s wait; party
pick on Bank Received 1.25 s (**over 1 s**); ledger drill 2.6 s incl. 2.5 s wait. Desktop: forms open within 2.5 s, tag pick at once, Crystal View
~5 s, saves under 1 s.

### Data created
Desktop (Next23, 19/12/2023): RATE_MAST 19/12/2023; Wh Sales 034/00006, 034/00007; Fine Jv 078/00005 (gold), 078/00006 (silver), 078/00007 made
and emptied (removed); Contra 017/00006, 017/00007, 017/00008 made and emptied (removed); Bank Received 005/00005; Sales Gold Tax Invoice
026/00024 (T-book old gold grid, P5-08); Estimate 032/00003. Opened and cancelled: Sales Order 00011 / 00009 (U323), Party master (nothing saved).
Web (tenant default, 01, 19/12/2026): RATE_MAST 19/12/2026; Wh Sales WHS/00020, WHS/00021; Fine Jv FJV/00007, FJV/00008, FJV/00009 emptied
(removed); Contra CON/00008, CON/00009, CON/00010 emptied (removed); Bank Received BKR/00007; Estimate 032/00003. Tag ORG00029 / ORG100063 sold.

### Coverage
Done through both screens: Daily Rate; Wh Sales (header Enter order, party help, tag pick, touch/West%, loose line, stone detail, receive row,
rate cut, totals, balance labels, save, reopen, desktop Print Menu + View, web print); Fine Jv (gold 3 rows with merge, silver, reopen, label,
emptied); Contra (unequal refusal, two vouchers, emptied); Bank Received; Ledger Report list and party detail in money and fine; Cash Bank; Sales
Estimate with OG typed amount; U323; P1USER rights. By SQL only: Stock Report, Tag Stock, the two sides of the books. Not done: Wh Sales edit and
delete, Wh Sales F1/Ctrl+D matrix, print page 2, report screens of Stock / Tag Stock, the blank-GST bill (not producible), web column change (blocked).

## Lane B4

## B4: 1 GB repeat of B3 after B299 / PR #591, isolated copy, visible Chrome (Win(2), 26 Dec 2026)

Asked by the Mac after B299 / PR #591 (ff55f753, on main). Build: newest origin/main **7c54bba6** (#592; contains #591 and #589). All work on an isolated copy cluster (127.0.0.1:55486); the lab web DB 55470 / tenant `default` is only read (one read-only snapshot for the copy, one read-only verify, one count of auth_session).

### Progress
- 20:10 IST start: lab 4000 (pid 5232), 4001 (pid 23084), 55470 (pid 22336) running; free RAM 2.0 GB of 8 GB; free disk C: 20 GB. Ports 4060/4061/4062/4063/55486 free.
- Build: worktree `C:\Users\DELL\wt\win2-b4` detached at origin/main **7c54bba6**; `pnpm install` 69 s; API `turbo build` 16 s; web `next build` 132 s with `API_ORIGIN=http://127.0.0.1:4060` (`middlewareClientMaxBodySize` 48 MiB, `proxyTimeout` 10 min). Lab build `wt\lab-build` not touched.
- Copy: PG16 cluster `lanes\B4\pg` on 127.0.0.1:55486 (initdb scram, random passwords in the lane's secrets file (not published)); `prisma migrate deploy` of the B4 build, `rls.sql`, `setup_roles.sql`; `lanes\B4\b4db.cjs copy` (B3's script, port/paths changed): one `REPEATABLE READ READ ONLY` snapshot on 55470, **179 tables, 6,611 rows, 85 sequences**. `verify.cjs`: 179 tables, **0 differ** (`verify-initial.txt`).
- API `start-api.sh` (dist of win2-b4, PORT 4060, tenant default, SEED_DEMO=0, heap 1024 MB, `TMPDIR`/`TEMP` = `lanes\B4\tmp`; aborts unless DATABASE_URL is 55486), pid 22492; web `start-web.sh` (`next start -p 4061`, heap 768 MB), pid 23936. Browser: Playwright with the installed **Google Chrome 159 (channel `chrome`), headless: false** (a visible window), 1366x768 viewport. Proof: the B4 login at 14:48:05 UTC created auth_session row 145 on 55486; the lab 55470 has 144 rows, newest 14:21:09 UTC.
- Copy before photos: BAR_DATA 48 rows, ENTITY_IMAGE 3 rows (7,827,221 B); database 36 MB.
- Photos: `lanes\B4\make_photos.py` (B3's generator, text "B4 TEST nnn"), **275 invented 4000x3000 JPEGs** `b4-photo-001..275.jpg`, 3,701,539-4,149,523 B each (all < 4 MiB), **total 1,086,253,241 B (1.01 GiB)**; sha256 in `lanes\B4\photos\photos-1-275.sha256`. Generation 20:11-20:33 IST (in parallel with the build and the tags).
- Tags: 275 new tags made **through the screen** on the copy in the visible Chrome: Tag Opening > Only Tag Entry (`/txn/tag-opening?mode=TAG GEN`, book TGN), item ORG, gross 1 g per row, Enter flow, Alt+S (20:18-20:36 IST): voucher 00010 (5 tags), 00011-00015 (54 each); every save `Saved — voucher #nn · 54 tag(s)`, ~3.3 min per 54-row voucher. Tags **ORG100068-ORG100342** (`tags.txt`; [`B4-ote-v1-saved-web.png`](../evidence/B4/B4-ote-v1-saved-web.png), [`B4-ote-00015-loaded-web.png`](../evidence/B4/B4-ote-00015-loaded-web.png)).
- Photos attached (20:38-20:50 IST): one browser, per voucher the Only Tag Entry screen loaded once, each row's Gross Wt cell clicked, panel `Tag image <tag> / <serial>` > **Select** > file chooser. **275 of 275 saved**, every `POST /api/stock/tag-image 200`; POST answered in 0.96-1.45 s (avg 1.12 s), picture shown 1.41-2.04 s (avg 1.66 s) (`photos-upload-1-275.jsonl`). **But the stored pictures are smaller than the files:** ENTITY_IMAGE 278 rows, **657,530,062 B** (B3: 1,093,911,116 B), and no stored sha256 equals a file. Cause: #589 (7a49b950, C5) added `web/apps/web/lib/shrinkPhoto.ts`, the desktop's BtnImgS_Click shrink (TR_TAG_OPBL.cs:11851-11885): a 4000-px-wide photo is scaled by 0.8 (3200x2400, `photoScale`: width > 3500) and re-saved as JPEG with a quality by its size; e.g. ORG100342 3,805,456 B -> 2,253,212 B. This is the desktop rule (not a finding); it means 275 camera photos are now ~0.66 GB, not 1.09 GB.
- To keep the run at the asked 1 GB, **185 more tags** (vouchers 00016-00019, Only Tag Entry, same flow) and **185 more invented photos** (`b4-photo-276..460.jpg`, same generator) were added.
- Photos 276-460 attached (21:05-21:13 IST) the same way: **460 of 460 saved** in all, POST 0.96-1.45 s (avg 1.11 s), shown 1.40-2.04 s (avg 1.65 s) (`photos-upload-all.jsonl`; [`B4-photo-001-after-web.png`](../evidence/B4/B4-photo-001-after-web.png), [`B4-photo-275-after-web.png`](../evidence/B4/B4-photo-275-after-web.png), [`B4-photo-450-after-web.png`](../evidence/B4/B4-photo-450-after-web.png)). ENTITY_IMAGE on the copy: **463 rows, 1,095,015,264 B** (460 B4 + 3 earlier; B3 had 1,093,911,116 B); database 1.17 GB. Photo files deleted after (sha256 lists kept).
- Snapshot `snap-prebackup.json`: company 01 **8,090 rows in 161 tables**; `images-prebackup.json`; reports `reports-before.json` (Ledger summary, Stock Report by item, Tag Stock, Sales Register: all 200).

#### Backup, first try: Playwright's default (off-the-record) context (21:16 IST)
- `B4INCOGNITO`-style run (Playwright `browser.newContext()`, which is Chrome's incognito-like profile), visible Chrome: `Received 4 MB` .. `Received 436 MB` every ~6 s, then after **52.6 s** the screen said **`The backup did not finish: the file is not complete and was not saved. Check the connection and press Backup again.`** ([`B4-backup-incognito-busy-web.png`](../evidence/B4/B4-backup-incognito-busy-web.png), [`B4-backup-incognito-failed-web.png`](../evidence/B4/B4-backup-incognito-failed-web.png), `backup-incognito-screen.json`); API: `the backup download was closed` (level 50), no company_backup_run row. Browser peak 981 MB (the off-the-record browser storage is kept in memory), free RAM min 1,717 MB (`mem-backup-incognito.txt`).
- Cause proven with `probe-quota.mjs`: writing 1,000 MB into the browser's own storage (OPFS) stops at **528 MB with `QuotaExceededError`** in the off-the-record context, and succeeds in a normal profile (both report a 10.7 GB quota). See **B4-01**. All further runs use a **normal persistent Chrome profile** (`lanes\B4\chrome-profile`, Playwright `launchPersistentContext`, channel chrome, visible), as an operator's own Chrome.

#### Results table (memory = peak working set; browser = the whole Chrome process tree under the Playwright node process; free RAM = lowest Task-Manager free physical memory, sampled ~every 1 s by `memwatch.ps1`)

| Step | Time (IST) | Duration | API peak | Web server peak | Browser peak | Lowest free RAM | Result |
|---|---|---|---|---|---|---|---|
| Backup, off-the-record context (B4-01) | 21:16 | failed at 52.6 s | 224 MB | 121 MB | 981 MB | 1,717 MB | `The backup did not finish: ...` at 436 MB |
| **Backup (check 1)**, normal profile | 21:19-21:21 | 120.8 s to the download | 241 MB | 123 MB | **669 MB** (at Chrome start; steady 540-570 MB during the whole download) | **1,738 MB** | `Backup Process Complete.`, 1,082,838,716 B |
| **Backup, `GET /backup/last` blocked 20 s (check 2)** | 21:22-21:24 | 144.1 s | 214 MB | 123 MB | 629 MB | 1,913 MB | `Backup Process Complete.`, file saved |
| **Restore sending, line cut 20 s at 51 % (check 3a)** | 21:25-21:26 | Check File 99 s incl. the cut | 235 MB | 139 MB | 611 MB | 1,956 MB | went on by itself, preview |
| **Restore sending, line cut 75 s at 30 % (check 3b)** | 21:27-21:29 | message after 42.9 s | 230 MB | 162 MB | 610 MB | 1,888 MB | plain message, Check File again worked |
| Close tab / close window after Check File (check 4) | 21:30-21:33 | - | - | - | - | - | upload deleted |
| Restore: sending 1 GB | 21:35:43-21:36:03 | 16.9 s | 253 MB | 177 MB | 536 MB | 1,837 MB | |
| Restore: check | 21:36:03-21:36:44 | 39.7 s | 335 MB | 177 MB | 565 MB | 1,627 MB | preview 8,090 / 8,090 rows |
| **Restore (check 5)** | 21:36:44-21:41:22 | 306.9 s | 304 MB | 177 MB | 708 MB | **1,608 MB** | `Restore Process Complete.` (free disk min 5,272 MB) |
| Silent drop during backup (extra, B3-07 fix) | 21:46-21:49 | message 120 s after the line froze | - | - | - | - | `The backup did not finish: ...` |

Headed Chrome 159 idles at ~540 MB in 8 processes on this laptop (headless Chromium in B3: ~400 MB in 4); B3's 1,371 MB was that idle + the 1 GB held in the page. Now the browser stays within ~+130 MB of its idle for the whole 1 GB download.

#### Backup (check 1), normal profile (21:19-21:21 IST)
- Company > Data Backup > Select > Backup in the visible Chrome: headers after 0.54 s; the page showed `Received 4 MB` ... `Received 511 MB` ... `Received 1,082 MB` ([`B4-backup-received-full-web.png`](../evidence/B4/B4-backup-received-full-web.png): progress bar + `Received 511 MB`, buttons disabled); body done 120.5 s, download event 120.8 s, `saveAs` 6.1 s; **`Backup Process Complete.`**, checksum `865f855f281a...` = company_backup_run row 1 ([`B4-backup-done-full-web.png`](../evidence/B4/B4-backup-done-full-web.png)). Net: `GET /api/backup/last 200`, `GET /api/backup 200`, `GET /api/backup/last 200`.
- File `Next26_261226_21.json.gz` **1,082,838,716 B** (`chkfile.cjs`): v3, company 01, 8,092 lines (header + 8,090 rows + end), unpacked 1,469,157,983 B, end line totals `{schemaTables 180, companyTables 161, excludedTables 19, rows 8090}`; **ENTITY_IMAGE 463/463 decode to the database sha256**.
- Disk: during the download the page's copy grows in the profile's `File System` folder (OPFS), then the browser's download copy and the saved file: free disk fell ~2.9 GB during one backup (14.7 -> 11.9 GB). The page's copy (1,082,838,716 B) stayed in the profile after the browser was closed at once; the next visit 3 min later kept it (younger than 5 min) and added a second (2 x 1.08 GB in the profile); the visit after that (> 5 min) removed both (profile 1.1 GB -> 22 MB). As PR #591 says ("a complete one after 5 minutes or at the next visit").
- **Check 1: PASS** (browser 669 MB peak, steady ~550 MB, vs 1,371 MB in B3; lowest free RAM 1,738 MB).

#### Check 2: line cut at the very end (21:22-21:24 IST)
- Playwright `page.route('**/api/backup/last')`: the first ask (before the download) passes; from the second ask (right after the last byte, 122.8 s) every ask is refused as a lost line (`route.abort('internetdisconnected')`) for 20 s; nothing else is touched.
- The page asked again every 2 s: **10 refused asks** (`FAILED GET /api/backup/last net::ERR_INTERNET_DISCONNECTED` 15:54:02 ... 15:54:20 UTC); during that the screen stayed busy with `Received 1,082 MB`, no message ([`B4-backup-lastblocked-lastcut-web.png`](../evidence/B4/B4-backup-lastblocked-lastcut-web.png)); at 143.0 s the ask went through, the Save followed: **`Backup Process Complete.`** ([`B4-backup-done-lastcut-web.png`](../evidence/B4/B4-backup-done-lastcut-web.png)), file **1,082,838,713 B** saved, read whole by `chkfile.cjs` (8,090 rows, 463/463 photos equal), checksum `fac71ae3ee6d...` = company_backup_run row 2. **Check 2: PASS** (B3-02 fixed).

#### Check 3: line cut while a restore file is sent
- Through `cutproxy.cjs` (127.0.0.1:4062 -> 4061; `/cut` destroys every connection and refuses new ones).
- **20 s cut at 51 %** (21:25 IST; `restorecut-50-20.log`, `restore-cut-50-20.json`): during the whole cut the screen showed only `Sending the file… 51%` and `Stop Sending` ([`B4-restore-cut-sending-50-web.png`](../evidence/B4/B4-restore-cut-sending-50-web.png), [`B4-restore-cut-offline-50-web.png`](../evidence/B4/B4-restore-cut-offline-50-web.png)); 4 s after the line came back `Sending the file… 59%` ([`B4-restore-cut-back-50-20-web.png`](../evidence/B4/B4-restore-cut-back-50-20-web.png)), then the preview `Backup of company 01 — Demo Jeweller, taken 2026-12-26 15:48 UTC: 8,090 rows. Now: 8,090 rows.` 50 s later with **no operator action** ([`B4-restore-cut-retry-50-20-web.png`](../evidence/B4/B4-restore-cut-retry-50-20-web.png)). Browser: `ERR_CONNECTION_RESET`, `ERR_SOCKET_NOT_CONNECTED` for the parts in flight, all re-sent. **PASS.**
- **75 s cut at 30 %** (21:27 IST; `restorecut-30-75.log`, `restore-cut-30-75.json`): after **42.9 s** without a line the progress went away and the panel said **`The file could not be sent completely. Nothing was changed. Check the connection and press Check File again.`** ([`B4-restore-cut-offline-30-web.png`](../evidence/B4/B4-restore-cut-offline-30-web.png); B3: `Failed to fetch` after 3 s). Line back at 75 s; operator pressed Check File again: preview after 60.1 s ([`B4-restore-cut-retry-30-75-web.png`](../evidence/B4/B4-restore-cut-retry-30-75-web.png)). The half-sent file (343,932,928 B) was removed when the new sending began. Nothing changed in the database. **PASS** (B3-03 fixed; the message comes after ~43 s, the "about 40 seconds" of the PR).
- **Check 3: PASS.**

#### Check 4: close the tab after Check File (21:30-21:33 IST)
- **Tab** (`closetab.log`, `closetab.json`): Check File of the 1 GB file until the preview (54.6 s, [`B4-closetab-preview-web.png`](../evidence/B4/B4-closetab-preview-web.png)), API temp folder then held the new upload `60bea8c9-... 1,082,838,716 B`; the tab was closed as a user closes it (`page.close({runBeforeUnload:true})`, another tab left open): **1 s later the file was gone**; API `DELETE /backup/restore/uploads/:id 200` (audit_log row 16:00:59 UTC). **PASS** (B3-04 fixed).
- **Whole Chrome window** (`closewin.log`; window closed by WM_CLOSE to Chrome's main window = its X): upload `572d4ab2-...` deleted, `DELETE /backup/restore/uploads/:id 200` at 16:03:23 UTC. **PASS.**
- LAB-SETUP (not a product fault): when Playwright itself shuts the browser (`context.close()`, which runs no page handlers), the upload of that session stays (two 1 GB files `12d8261f-...`, `950c1c8d-...` from the two cut runs); they were deleted by hand at 21:42 IST to keep disk free (the 1-hour sweep was proven in B3).
- **Check 4: PASS.**

#### Check 5: audit row of a restore longer than 25 s (21:35-21:41 IST)
- Company > Data Backup > Restore Data > the 1,082,838,716 B file > Check File 56.6 s (sending 16.9 s, check 39.7 s) > preview 8,090 / 8,090 rows > `Restore…` > confirm `This replaces all 8,090 rows now in company 01 — Demo Jeweller (every year and location) with the 8,090 rows of the backup taken 2026-12-26 15:48 UTC. Type the company code to confirm.`, code 01, password, reason > **`Restore Process Complete.` `Company 01: 8,090 rows restored in place of 8,090. The replaced rows are in the protected archive (restore run 48); 4 password(s) and key(s) were kept. Reload the page before you continue.`** in **306.9 s** ([`B4-restore-preview-web.png`](../evidence/B4/B4-restore-preview-web.png), [`B4-restore-confirm-web.png`](../evidence/B4/B4-restore-confirm-web.png), [`B4-restore-running-web.png`](../evidence/B4/B4-restore-running-web.png), [`B4-restore-done-web.png`](../evidence/B4/B4-restore-done-web.png)). (B3's 178 s restored into an emptied company of 2,271 rows; B4 restored over the full company, archiving all 8,090 rows with the photos.)
- `audit_log` on the copy: `16:05:16 POST /backup/restore/uploads 200`, `16:05:58 POST /backup/restore/preview 202`, **`16:06:39.022 POST /backup/restore 202` (login admin)**; the API log has **0** `audit-write-failed`. **Check 5: PASS** (B3-05 fixed).
- Disk: database 1.17 GB -> **4.58 GB** (ENTITY_IMAGE 2.27 GB with the dead rows, archive 2.28 GB); free disk min 5,272 MB during the restore (with the two leftover uploads still there).

#### Restore identity checks
- Photos: ENTITY_IMAGE **463 rows, 1,095,015,264 B**; key, instance, size and sha256 of every row identical (`images-prebackup.json` = `images-afterrestore.json` byte for byte). On screen (`viewlist`): tags 1 ORG100068, 275 ORG100342, 460 ORG100527 picture shown, `<img>` decodes 3200 x 2400, `image/jpeg · 2220 / 2201 / 2269 KB` ([`B4-restored-photo-001-web.png`](../evidence/B4/B4-restored-photo-001-web.png), [`B4-restored-photo-275-web.png`](../evidence/B4/B4-restored-photo-275-web.png), [`B4-restored-photo-460-web.png`](../evidence/B4/B4-restored-photo-460-web.png)). **PASS**
- Tables (`snap.cjs`, count + md5 of every row incl. row_id): **all 161 company-01 tables identical (8,090 rows)**; of the other tables only the run's own records differ (audit_log 1,303->2,018, auth_session 168->177, company_backup_run 0->2, company_reset_archive 0->8,090, data_repair_run 47->48). **PASS**
- Reports through the copy API (`reports-before.json` vs `reports-afterrestore.json`): Ledger Report summary, Stock Report by item, Tag Stock (265,254 B of JSON with the 460 new tags), Sales Register: **all four identical byte for byte. PASS**

#### Extra: silent line drop during a backup (B3-07 fix)
- `backupfreeze-run.log`: 20 s into the download the proxy stopped moving bytes (sockets open). Screen busy with the `Received … MB` frozen at 30/60/90 s ([`B4-backup-freeze-60s-freeze-web.png`](../evidence/B4/B4-backup-freeze-60s-freeze-web.png)); at **120 s** the page stopped and said `The backup did not finish: the file is not complete and was not saved. Check the connection and press Backup again.` ([`B4-backup-freeze-end-freeze-web.png`](../evidence/B4/B4-backup-freeze-end-freeze-web.png)); no download, no company_backup_run row, the partial copy in the browser storage removed (profile 27 MB). **PASS.**

#### Rights text ("You Have No Rights....." / "You Have No Print Rights.....")
- A User-type login was made on the copy through Company > User Create (`B4USER`, type User, Alt+S -> `User Are Created.`; [`B4-user-create-saved-web.png`](../evidence/B4/B4-user-create-saved-web.png)). In Lite the new user gets **all 488 USER_SET rows with View/Edit/Delete/Print = Y** (the rights grid is hidden in Lite, D36 / MS_USER :1489-1495), so no refusal can be reached through the Lite screens: as B4USER, Data Backup started a download (`GET /api/backup 200`, left by navigating away; no run recorded, the partial copy removed), Group Alt+S answered the normal check `Please Select Sales and Purchase Account And Try`, Alt+P / Alt+D nothing refused ([`B4-rights-backup-print-web.png`](../evidence/B4/B4-rights-backup-print-web.png), [`B4-rights-group-save-web.png`](../evidence/B4/B4-rights-group-save-web.png)). **NOT CHECKED on screen** (no screen way to take a right away in Lite; USER_SET was not written by SQL). Source: the texts are in `web/apps/api/src/modules/rbac/utilityRefusal.ts`, `userMaster.ts`, the master pages' `NO_RIGHTS` / `NO_PRINT_RIGHTS`.

### Findings

PR #591 works at 1 GB in a visible Chrome: all five checks PASS, every table and all 463 photos identical after the restore. One new item:

#### B4-01 [B] Data Backup — in a private (incognito / Playwright default) browser window a backup over ~0.5 GB always fails, with a "check the connection" message
- Severity: low (a normal Chrome profile works; a shop that uses a private or guest window for the web app cannot back up a big photo company and is told to check its line)
- Scenario (exact): copy of the lab web DB with 460 tag photos (1.10 GB); build main 7c54bba6; Google Chrome 159 opened by Playwright `chromium.launch({channel:'chrome', headless:false})` + `browser.newContext()` (Chrome's off-the-record profile, as an Incognito window); login admin, Company > Data Backup > Select > Backup.
- Desktop (expected): `UT_BKP.cs:1198-1251` writes the backup with SQL Server `BACKUP DATABASE ... TO DISK`; no browser storage is involved; the backup completes (`Backup Process Complete.`, `UT_BKP.cs:1250`).
- Web (actual): `Received 4 MB` ... `Received 436 MB`, then after 52.6 s **`The backup did not finish: the file is not complete and was not saved. Check the connection and press Backup again.`**; API `the backup download was closed`; no company_backup_run row; browser peak 981 MB (off-the-record storage is in memory). The line was fine. Probe in the same kind of context (`lanes\B4\probe-quota.mjs`): `navigator.storage.estimate()` reports a 10.7 GB quota, but writing to `navigator.storage.getDirectory()` stops at **528 MB: `QuotaExceededError: The operation failed because it would cause the application to exceed its storage quota.`**; in a normal profile 1,000 MB are written. `web/apps/web/lib/backupDownload.ts` `diskSink()` succeeds at the start (the folder exists), so `receive()` never falls back to `memorySink()`; the write error mid-way drops the copy and `page.tsx` `backup()` shows the generic `NOT_COMPLETE` text.
- Evidence: [`B4-backup-incognito-busy-web.png`](../evidence/B4/B4-backup-incognito-busy-web.png), [`B4-backup-incognito-failed-web.png`](../evidence/B4/B4-backup-incognito-failed-web.png), `lanes\B4\backup-incognito.log`, `backup-incognito-screen.json`, `mem-backup-incognito.txt`, `probe-quota.mjs` output (above).
- Edition check: Data Backup is Lite (B12).
- Needed: when the browser storage refuses to grow (`QuotaExceededError` from the writable), say so in words and what to do, e.g. `The browser has no room to keep the backup file (a private window keeps only about 0.5 GB). Open DataCare in a normal window, or free space on the disk, and press Backup again.`; optionally estimate the room before starting (the backup's size is not known in advance, so a write error must be the trigger). Why: the owner must not chase a network problem that does not exist, and must know a private window cannot hold a big backup.
- Fix hint: `web/apps/web/lib/backupDownload.ts` (`receive`, `diskSink().write`) and the message choice in `web/apps/web/app/(app)/backup/page.tsx` `backup()`; `docs/handbook/web/data-backup.md` (browser requirements).
- How to verify: same company, Chrome Incognito window (or Playwright `newContext()`): the screen names the browser's storage limit instead of the connection; in a normal window `Backup Process Complete.` as in check 1.
- Plan check: B299 / #591 covers the disk copy ("Without that storage (or without https) the page works as before") but not storage that exists and then refuses; B3-01..07 do not cover it. Proposed row: `B-new (low) | Data Backup in a private/incognito window: browser storage stops at ~528 MB (QuotaExceededError), backup >0.5 GB always fails with "Check the connection"; name the cause (B4-01)`.

### Coverage
- Build 7c54bba6 (newest main, #591 + #589 + #592) on spare ports 4060/4061 (+ proxy 4062/4063), copy 55486 (179/179 tables equal at start); API proven on the copy (auth_session row on 55486 only). PASS.
- Data: 460 tags made through Only Tag Entry (10 vouchers 00010-00019), 460 invented photos attached through the Tag image panel (460/460, POST 0.96-1.45 s). Since #589 the page shrinks a photo as the desktop does (`shrinkPhoto.ts`, TR_TAG_OPBL.cs:11851-11885: 4000 px -> 3200 px, quality by size), so 275 photos gave only 0.66 GB; 185 more were added to reach **1,095,015,264 B** of stored photos (B3: 1,093,911,116 B). Not a finding.
- Check 1 memory: PASS (browser 669 MB peak at start, ~550 MB steady; free RAM min 1,738 MB). Check 2 end-of-download cut: PASS. Check 3 sending cut 20 s / 75 s: PASS / PASS (message after 42.9 s). Check 4 tab close and window close: PASS / PASS. Check 5 audit row: PASS. Silent drop 2-minute rule: PASS. Rights text: NOT CHECKED (unreachable in Lite screens; above).
- Restore over the full company: `Restore Process Complete.` 306.9 s; photos, 161 tables, 4 reports identical: PASS.
- Browser storage copies: a complete 1 GB copy stays in the profile until the next Data Backup visit after 5 min when the browser is closed at once (2 x 1.08 GB seen, then removed); a broken or abandoned download leaves nothing (freeze run and the B4USER run: profile 27-39 MB). Disk need of one backup on the PC is therefore ~2-3 x the file while it runs (page copy + browser download + saved file). As documented by #591; noted for the handbook's disk advice.
- Observation (not investigated, outside this lane): on every login the dashboard's `GET /api/reports/trial-balance?coYear=2026-2027` answers 403 for admin on the copy (data of the lab DB), in all runs.
- Not covered: a file of several GB; the desktop (not needed, not used); the 1-hour sweep (proven in B3).
- LAB-SETUP check: absolute times and free-RAM figures are this 8 GB laptop with the desktop, SQL Server, the lab web and other lanes running; the lead rebuilt the lab 4000/4001 at 21:03 IST during this run. Playwright's own `context.close()` does not run page handlers, so uploads of those sessions stayed (not a user path).

### Cleanup (21:47-21:55 IST)
- Cut proxy (pid 18688), copy API 4060 (pid 22492) and web 4061 (pid 23936) stopped; cluster 55486 stopped (`pg_ctl stop -m fast`) and `lanes\B4\pg` deleted; API temp `lanes\B4\tmp`, Chrome profile `lanes\B4\chrome-profile`, the backup file (1,082,838,716 B; the lastcut file was deleted right after its check) and all 460 photo files deleted (`photos\photos-1-275.sha256`, `photos-276-460.sha256` kept); worktree `C:\Users\DELL\wt\win2-b4` removed completely and pruned. No Playwright browser left (0 `chrome-headless-shell`; the visible Chrome windows were closed after each run). Free disk C: 22 GB at the end.
- Lab: 55470 (pid 22336, started 10:03 IST) untouched and running, only read (one read-only snapshot, one read-only verify, two read-only counts of auth_session). **4000 / 4001 have new pids (20084 / 20120, started 21:03:11-12 IST) because the lead rebuilt the lab to `eba056ce` (#593) during this run** - not by B4, which never connected to them; both answer (`/health 200`, `/login 200`). `git status` of `C:\Users\DELL\datacare-web` 0 lines; `git fetch origin` and the worktree add/remove were the only git actions.
- Kept: `lanes\B4\` scripts (`b4db.cjs`, `verify.cjs`, `snap.cjs`, `images.cjs`, `chkfile.cjs`, `b4web.mjs` with the new `lastcut`, `closetab`, `mkuser`, `rights` modes and the persistent profile, `cutproxy.cjs`, `memwatch.ps1`, `peaks.sh`, `probe-quota.mjs`, `make_photos.py`, `start-*.sh`, `build.sh`), snapshots, image hash lists, report captures, memory samples, run logs; the lane's secrets files (not published) (passwords of the deleted cluster / copy user only).
