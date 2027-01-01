# Win(2) lane Z14: the silver and wholesale day beside the desktop (1 Jan 2027)

## Decisions (Mac, 1 Jan 2027)

| Item | Decision |
|---|---|
| Z14-G362 (the balancing `+` row of an approval sale, and a Stock Adjust `+` row) | **SAME as the source; no web change.** The lab desktop (July 2025 build) writes the sale's balancing `+` row as Sale (`S +`, SR_NO 7, VCH_TYPE TGSL) and a Stock Adjust `+` row as Purchase (`P`). The NextDm March 2026 source writes both as In: `unified/src/csharp_nextdm/DataCareNext/Ac_Stock.cs:100-121` (approval sale: SR_NO 5, TR_TYPE `I`, `+`) and `:54` (Stock Adjust: `CASE WHEN A.ITM_SIGN = '+' THEN 'I' ELSE 'O' END`), as the web does. The day's In / Pr columns differ between the two builds; the closing and the tag stock are equal. |
| Z14-G363 (Order Cancel book ORC: BOOK_INOUT O / short name SADJ; desktop 081: I / ODCAN) | **Recorded, no effect.** No money or stock effect was seen; the book codes stay as they are. |
| Z14-G364 (a sold tag's weight in a purchase edit) | **WEB-CHANGE.** The web keeps refusing the change (the desktop saves it and leaves the tag at -1.000 g in stock) and now says so in plain words; see `docs/handbook/web/desktop-adaptations.md` "A sold tag's weight in a purchase edit (G364)" and row 42 of the Z10 table in `WIN2-Z1-Z7-Z10-D8-D9.md`. |


Lane Z14 (heavy). Web Lite on the lab laptop, main 9c38704ba, company **03** Z1 KESAR JEWELLERS (2026-27).
Desktop NextDm Lite abc, company 01, 2023-24. SQL read-only. No pictures in this record.
Desktop working date (ribbon `mMainDt`, session only, `MDI_FORM.cs:14075-14155`) set from 28/12/2026 to **10/02/2024**
at ~09:35 so vouchers save inside 2023-24; to be put back to 28/12/2026 at the end. Windows clock untouched.

## Saved on both sides (running list)
| Side | What | Key |
|---|---|---|
| Desktop | Party 000231 Z14 SILVER TRADERS, group 20 SUNDRY DEBTORS, no opening | AC_MAST |
| Desktop | Item Z14SC Z14 SILVER COIN, product OR, group SL, Rate Per **Pcs Wise** (RATE_TYPE P), unit GMS | ITEM_MAST |
| Web | Item Z14SC Z14 SILVER COIN, OR / SL, Rate Per **Pcs Wise** (P) (first save took my typo: name ORNAMENTS SL, tag type Z; corrected on the screen, saved again) | ITEM_MAST 03 |
| Web | Party 100203 Z14 SILVER TRADERS, group 20, no opening | AC_MAST 03 |
| Desktop | Wh Sales 034/**00013** (Gold) and 034/**00014** (Silver), 10/02/2024, party 000231 | RATE_CUT_DATA |
| Web | Wh Sales WHS/**00003** (Gold) and WHS/**00004** (Silver), 01/01/2027, party 100203 | RATE_CUT_DATA 03 |
| Desktop | Tag Opening 000/00017: ORG00062-ORG00066 (5, 6, 7, 8, 9 g), counter 001 | BAR_DETL |
| Desktop | Approval Isu 018/00014 (5 tags), Approval Rtn 019/00012 (ORG00062, 63), Sales 026/00051 from approval 00014 (ORG00064, 65; credit 99,498) | APR_DETL / SL_DATA |
| Web | Tag Opening TOP/00003: ORG100003-ORG100007 (5-9 g) | BAR_DETL 03 |
| Web | Daily Rate 01/01/2027 gold 70000 / silver 80000 (GO 64400), so the approval prices like the desktop's rate view | RATE_MAST 03 |
| Web | Approval Isu TUR/00002 (5 tags), Approval Rtn TRR/00001 (ORG100003, 04), Sales SL/00002 from approval 00002 (ORG100005, 06; 99,498) | APR_DETL / SL_DATA 03 |
| Desktop | Sales Order 020/00017 (ORG 1 pc 10 g, del date 20/02/2024, cash advance 5000); Order Cancel 081/00011 (paid back cash 5000); Tag Cancel 016/00005 (ORG00062); Stock Adjust 063/00005 (ORS + 1/50 g t80, - 1/20 g t80) | SL_ORD_* / BAR_CAN / MAIN_STOCK |

## Part 1: silver by piece and by weight; Wh Sale with fine gold and fine silver, rate cut given and taken, receive against fine, kasar fine

Typed the same on both (keyboard, Enter walk; Esc from the issue grid to the receive grid, Esc again to Ac Amt Dr):
- **V1 Item Type Gold**: issue ORG 1 pc 20.000 touch 92; receive 999 GOLD 5.000 touch 99.5; rate cut **given**: Ac Fine Cr 5,
  1gm Rate 6000 (Ac Amt Dr derived); Ksr Fine Cr 0.025; Received Cash 10000.
- **V2 Item Type Silver**: issue ORS (by weight) 1 pc 500.000 touch 80; issue Z14SC (by piece) 10 pcs 100.000 touch 99.9
  ItRate 1200; receive FSL 200.000 touch 99.9; rate cut **taken**: Ac Fine Dr 50, 1gm Rate 75 (Ac Amt Cr derived); Ksr Fine Dr 0.1.

| Figure | Desktop 034/00013 \| 00014 | Web WHS/00003 \| 00004 | Result |
|---|---|---|---|
| Issue fine / receive fine | 18.400 / 4.975 \| 499.900 shown (400.000 + 99.900), 199.800 | same | SAME |
| Piece item | ItAmt 12000.00 (10 x 1200), its 99.900 fine **not** in Tot Fine Dr (priced line) | same | SAME |
| Ac Amt Dr / Cr derived | 30000.00 \| 3750.00 | 30000.00 \| 3750.00 | SAME |
| Tot Fine Dr / Cr / Os Fine | 18.400 / 10.000 / 8.400 \| 450.100 / 199.800 / 250.300 | same | SAME |
| Net Received / Payment, Os | 30000 Rec, cash 10000, Os 20000 \| Pay 3750, Rec 12000, Diff 8250.00 Rec | same | SAME |
| Focus after 1gm Rate Enter | Received Cheque (V1) \| Payment Cheque (V2) | same | SAME |
| Balance labels before V1 | `: Amt : Gold : Silvr` | `0.00 : Amt 0.000 : Gold 0.000 : Silvr` | G346 (known, not refiled) |
| Balance labels before / after V2 | Op 20000.00 Dr, 8.400 Dr Gold, (none) Silvr; Cl **28250.00 Dr Amt, 8.400 Dr Gold, 250.300 Dr Silvr** | Op same (0.000 Silvr); Cl same | SAME (three balances) |
| RATE_CUT_DATA | SL_FINE 18.4/400, PR_FINE 4.975/199.8, DR_AMT 30000/0, CR_AMT 0/3750, DR_FINE 0/50, CR_FINE 5/0, FINE_RATE 6000/75, KSR 0.025 Cr / 0.1 Dr, SL_NET 30000/12000, SL_CASH 10000/0, SL_BILL_OS 20000/12000, PR_NET 0/3750, PR_BILL_OS 0/3750 | identical values | SAME |
| RATE_CUT_ISU / REC | ORG 1/20/18.4; ORS 1/500/400; Z14SC 10/100/99.9 rate 1200 amt 12000; REC 999 5/4.975, FSL 200/199.8 | identical | SAME |
| AC_DATA (8 rows each) | V1: party Dr 30000 with fine 5.000 '+' (rate cut, Cr 00003 SALES GOLD 30000); party fine 18.400 '-' (issue, 00003); 4.975 '+' (receive, 00008); kasar 0.025 party '+' / 00098 '-'; cash Cr party 10000 / Dr 00001. V2: party Dr 12000 (coin, 00004, FINE_RATE 75); party Cr 3750 with fine 50 '-' (rate cut taken, 00009); 400 '-' (00004), 199.8 '+' (00009), kasar 0.1 '-' / 00098 '+' | identical row keys (..01/02/23/27/28/29/43/44; ..04/05/11/12/25/31/33/34), amounts, signs, fines, FINE_RATE; accounts SALES/PURCHASE (gold), SLVSALE/SLVPURC, FINEKSR, CASH | SAME figures; account codes: gold SALES/PURCHASE = B376 (old company 03), silver/kasar are the web's own codes |
| Party balances after (AC_DATA sum) | money 28250 Dr; gold 8.400 Dr; silver 250.300 Dr | same | SAME |
| MAIN_STOCK | ORG S - 1/20/18.4; 999 P + 5/4.975; ORS S - 1/500/400; Z14SC S - 10/100/99.9 amt 12000; FSL P + 200/199.8; **ORS and Z14SC both SR_NO 1** | identical (also both SR_NO 1) | SAME (desktop quirk copied) |
| Print WhSalesBill | in-app View works now: Issue/Received items, Isu/Rec Fine 199.800/400.000/12000, Rate Cut Rate 75.00 50.000 3750.00, Kasar 0.100, Bill Total, Bill Outstanding 250.300 / 3750.00 / 12000.00, Op 20000 Dr / Cl 28250 Dr, Gold 8.400 Dr both, **Closing Silver : -250.300 Dr** (rpt does not take Abs of silver); V1 Cash Amount 10000, Outstanding 8.400 / 20000 | same figures and lines, also `-250.300 Dr`; title from the book name ("WHOLESALE SALE" vs "Wh Sales") | SAME |

Part 1 verdict: **no difference** in stored rows, ledger, stock or print. Side notes (record only): the desktop print's
`Closing Silver : -250.300 Dr` (minus sign) is copied by the web; MAIN_STOCK SR_NO 1 twice is on both.
only by the form's Print, `TR_WH_SALE.cs:13638-13678`).

## Part 2: Approval Isu of five tags, two returned, two sold from the approval, one left open

Same on both: Tag Opening of 5 ORG tags 5/6/7/8/9 g (counter 001); Approval Isu of all five to Z14 SILVER TRADERS;
Approval Rtn: Isu No help -> the issue -> Enter -> **"All Item In This Voucher Import?" No** -> typed tags 1 and 2;
Sales (desk 026 Gold Tax Invoice, web SL): party, **A** -> approval help -> the issue -> Enter on Apr No ->
**"All Approval Tag In This Voucher Import?" Yes** (No imports nothing on the desktop, `TR_SALE.cs:19815-19818`; a typed
approval tag is not in the stock help) -> 3 tags -> row 3 **Ctrl+D**, "This Row Record will Removed permantley ?" Yes ->
credit sale of 2 tags.
Rate: desktop priced 6440 from its login rate view (`TR_APR_ISU.cs:5073-5095`, RtView kept from a day with rates since
the working date 10/02/2024 has none, `MDI_FORM.cs:14126-14133`); the web's day 01/01/2027 had no rate, so it priced 0
(same rule, B249) until I saved the web Daily Rate for 01/01/2027; then 6440 on both. Lab data, not a difference.

| Figure | Desktop | Web | Result |
|---|---|---|---|
| Approval Isu lines | 5 x ItRate 6440, ItAmt 32200/38640/45080/51520/57960, total 35.000 g / 225,400 | same | SAME |
| APR_DETL issue after all | SR1,2 ISU_REC Y (returned); SR3,4 Y (sold); SR5 **N** (open) | same | SAME |
| APR_DETL return rows | 019/00012 INOUT I, ISU_NO 00014, ISU_DBCD 018, ISU_SRNO 1/2 | TRR/00001 I, ISU_NO 00002, TUR, 1/2 | SAME (issue rows: desktop ISU_NO '' / ISU_SRNO 0, web null: B200 family, not refiled) |
| Sale | SL_DETL ISU_NO/DBCD/SRNO 00014/018/3,4; NET 96,600, GST 2,898, TOT 99,498, BILL_OS 99,498 | 00002/TUR/3,4; same money | SAME |
| Sale ledger | party Dr 99,498; 00003 Cr 96,600 (one row ..08); GST Cr 2,898 | party Dr 99,498; SALES Cr 45,080 + 51,520 (one row per line, keys `..107`/`..207`); GST 2,898 | totals SAME (row split = March-source posting; LAB.md July/March note) |
| After Ctrl+D | box "Please Save This Voucher Then Effect...." and the totals stay at 3 rows (154,560 / 159,197) until a cell is walked, then 96,600 / 99,498 | no box; totals 96,600 / 99,498 at once | web friendlier; desktop stale totals recorded only |
| MAIN_STOCK tags | issue O -, return I +, sale: **S - (SR 1) and S + (SR 7), VCH_TYPE TGSL** | issue O -, return I +, sale: **S - (SR 3) and I + (SR 5), VCH_TYPE SL** | see G362 |
| Approval Rpt Panding / InOut / Isu | ORG00066 1 / 9.000; InOut 5 / 35.000 out 5 in 4 pending 1; Isu 5 tags 225,400 | same figures | SAME (web Panding title "Panding Approval Report", desktop prints "Approval In Out Report" on the Panding button; look) |
| Tag Stock | Apr Pending ORG00066; Stock Tag ORG00062, 63; Out Tag 7 rows 50.000 (5 APISU + 2 TGSL: the sold tags twice) | Apr Pending ORG100007; Stock Tag ORG100003, 04; Out Tag 7 rows 50.000 (5 TUR + 2 SL) | SAME |
| Stock Report ORG, the day | Op 7/26.000, Pr 5/35.000, **In 2/11.000**, Ou 5/35.000, Sl 3/35.000, **Cl 8/17.000** (columns do not add up: the S+ rows count only in Cl) | Op -2/-1.000, Pr 5/35.000, **In 4/26.000**, Ou 5/35.000, Sl 3/35.000, Cl -1/-10.000 (columns add up) | day movement SAME (+1 pc, -9.000 g); In column differs -> G362 |

### Z14-G362 [G] Stock Report (and MAIN_STOCK) - a sale from an approval: the balancing + row is In on the web, Sale on the lab desktop
- Severity: low-medium (the Stock Report In column of the day differs by the sold approval tags; closing and tag stock equal)
- Scenario: as Part 2 above (5 tags out on approval, 2 returned, 2 sold through Apr No); Stock Report, It Code ORG, From/To the day, Item.
- Desktop (lab build July 2025): sale writes MAIN_STOCK per tag `S -` (SR_NO 1) and `S +` (SR_NO 7), VCH_TYPE TGSL; Stock Report In 2 / 11.000 (the two returns only), Sl 3 / 35.000, Cl 8 / 17.000.
  Source (March 2026 `csharp_nextdm/DataCareNext/Ac_Stock.cs:100-121`, the stock writer Data Refresh uses): the approval sale's balancing row is `SR_NO 5, TR_TYPE 'I', ITM_SIGN '+'` from SL_DETL `ISU_NO <> ''` - the web's row.
- Web: `S -` (SR 3) and `I +` (SR 5), VCH_TYPE SL; Stock Report In 4 / 26.000 (returns + the two sold tags), Sl 3 / 35.000.
- Decided: SAME as the March source (see Decisions above).
- How to verify: the same day's Stock Report In column equals on both.
- Plan check: B249 / W1 approval round trip checked ISU_REC and APR_ISU, not the stock report columns.


## Part 3: Sales Order with an advance, cancelled; Tag Cancel; Stock Adjust both ways

Typed on both: Sales Order, party Z14 SILVER TRADERS, line ORG 1 pc 10 g (no rate), Upi / Cash Amt **5000** (advance);
Order Cancel: OrdNo help -> the order -> row filled OrdAmt 5000, AdjAmt 5000, Ksar 0, PaidAmt 5000, PaiidAc CASH (defaults), Save;
Tag Cancel of one returned approval tag (desk ORG00062, web ORG100003); Stock Adjust ORS: + 1 pc 50 g touch 80, - 1 pc 20 g touch 80.
Desktop keyboard notes (record only): the Sign cell takes `+` / `-` (my first `+` was a key-send slip: "Please Insert Item Sign + or - then Try");
the Sales Order line DelDate cell must hold a date before Enter goes on; the order Enter walk is Size -> Remark box -> Pcs on both apps.

| Figure | Desktop | Web | Result |
|---|---|---|---|
| Order advance ledger | 020/00017: party Cr 5000 / 00001 cash Dr 5000 | SOR/00002: party Cr 5000 / CASH Dr 5000 | SAME |
| SL_ORD_DATA | ADV_AMT 5000, CASH_AMT 5000, NET 0 | ADV_AMT 5000, CASH_AMT 5000, NET 0 | SAME |
| **Where the advance goes on cancel** | 081/00011: party **Dr 5000** / cash **Cr 5000** (paid back in cash); party money balance back to before the order | ORC/00001: party Dr 5000 / CASH Cr 5000 | SAME |
| SL_ORD_ADJ | order row 020 SR 1 VCH_TYPE SLORD INOUT I sign + 5000; cancel row 081 **SR 0**, VCH_TYPE ODCAN, **INOUT I**, sign -, PAID 5000, BAL 5000, PAID_AC 00001 | order row SOR SR 1 VCH_TYPE SOR I +; cancel row ORC **SR 1**, VCH_TYPE SADJ, **INOUT O**, -, 5000, 5000, CASH | G363 (book seed) |
| Pending-order help | lists the open orders of all parties (3) | lists Z14's (only open one in 03) | SAME rule |
| Tag Cancel stock | 016/00005 one row TGCAN O - 1/5.000 ORG00062 (no loose stock back) | TGC/00001 TGCAN O - 1/5.000 ORG100003 | SAME |
| Stock Adjust grid total | 2 pcs 70.000 g fine 56.000 (signs ignored in the total) | 2 / 70.000 / 56.000 | SAME |
| Stock Adjust MAIN_STOCK | TAG_NO 'N'; **+ row TR_TYPE P**, - row O; VCH_TYPE STKAD | TAG_NO 'N'; **+ row TR_TYPE I**, - row O; VCH_TYPE STADJ | G362 (second case) |
| Stock Report ORS, the day | **Pr 1/50.000**, Ou 1/20.000, Sl 1/500.000 | **In 1/50.000**, Ou 1/20.000, Sl 1/500.000 | G362 |

### Z14-G363 [G] Books (web seed) - Order Cancel book is BOOK_INOUT O / short name SADJ; the desktop's 081 is I / ODCAN
- Severity: low (no money effect seen; the cancel row of SL_ORD_ADJ carries INOUT_TYPE O and VCH_TYPE SADJ)
- Desktop: BOOK_DATA 081 Order Cancel BOOK_SNAME ODCAN, BOOK_INOUT I; the cancel writes `VCH_TYPE = FormBookSname`, `INOUT_TYPE = FormBookInOut` (`TR_SL_ORD_ADJ.cs:3540-3541`, `:3611-3612`) and SR_NO 0 on the cancel row.
- Web: BOOK_DATA ORC (companies 01, 02, 03) BOOK_SNAME SADJ, BOOK_INOUT O; SL_ORD_ADJ cancel row VCH_TYPE SADJ, INOUT_TYPE O, SR_NO 1. Sales Order book SOR short name SOR (desktop SLORD).
- Decided: recorded, no effect (see Decisions above).

G362 second case: the March source writes a Stock Adjust `+` row as `TR_TYPE 'I'` (`csharp_nextdm/DataCareNext/Ac_Stock.cs:54`,
`CASE WHEN A.ITM_SIGN = '+' THEN 'I' ELSE 'O' END` from BAR_CAN_DETL) - the web's value; the lab desktop (July 2025) saved `P`.

## Part 4: corrections

Saved for this part: desktop Purchase 035/00003 (Z1 SUPPLIER ONE 000229, ORG 2 pcs 20 g t92 @6000 = 110,400, tags ORG00067/68 10 g each),
Sales 026/00052 (ORG00067, 000231, 66,332), Cash Received 001/00011 (10,000, then deleted); web Purchase 035/00001 (100201, same
line, tags ORG100008/09), Sales SL/00003 (ORG100008, 100203, 66,332), Cash Received RCT/00002 (10,000, then deleted).

| Step | Desktop | Web | Result |
|---|---|---|---|
| (a) Purchase edited after tag 1 is sold: rate 6000 -> 6100 | allowed; AC_DATA 000229 Cr / 00008 Dr **112,240** | allowed (rate only); 100201 Cr / PURCHASE Dr 112,240 | SAME money |
| (a) same edit plus the sold tag's GrWt 10 -> 9 in the purchase tag grid | **allowed, no message**; saved BAR_DETL ORG00067 9.000; MAIN_STOCK purchase `+ 9.0`, sale `- 10.0` (tag stock now -1.000 g); sale SL_DETL still 10.000 | **refused**: `tag ORG100008 is already issued: its item, pieces and weights cannot be changed or removed` (400), nothing saved | G364 |
| (a) Delete the purchase | `You Cant Delete This Voucher Because  Tag Use in Sales Transection....` at once (`TR_PURC.cs:13434-13442`) | `You Cant Delete This Voucher Because Tag Use in Sales Transection....` at once (U286) | SAME (one space less on the web; text only) |
| (b) Cash Received 10,000 "Z14 AGAINST BILL ..." | party Cr / cash Dr 10,000; **BILL_OS_DATA unchanged** (Lite receipts do not set off bills; only TR_BILL_TO, not a Lite menu, does) | same; BILL_OS_DATA unchanged | SAME |
| (b) Delete that receipt | "Are You Sure To Delete This Voucher now?" Yes -> "Delete Success."; CASH_DATA / AC_DATA rows gone; bills unchanged | same question and message; rows gone; bills unchanged | SAME |
| (c) Bill's party changed (000231 -> 000230 / 100203 -> 100202), saved | SL_DATA, AC_DATA (3 rows), BILL_OS_DATA and MAIN_STOCK all carry the new party; old party's rows gone. Screen: the bottom closing label kept the old party's figure (194080.00 Dr) after the change until save | same rows on the new party (sales leg per line, key ..107) | SAME rows (desktop stale label: record only) |
| (d) Lock Date | not changed on the desktop. Source: Company form Lock Date box, `UPDATE CO_SET SET LOCK_DATE`, "Lock Date Is Set..." (`MS_COMPANY.cs:7095-7112`); every voucher refuses save **and** delete when `MsLockDt >= VchDate` (inclusive) with `You Cant Save and Delete This Voucher Becouse Lock Date is = <date> ....`, checked before the delete question (`TR_CASH.cs:2941-2943`, `:3207-3209`; `TR_SALE.cs:14897`, `:16120`; `TR_WH_SALE.cs:12816`); a "last day lock" setting moves it to yesterday at login (`MS_OPNCOMP.cs:1506-1510`) | web company 03: Company > double-click footer > Lock Date 01/01/2027 Enter -> "Lock Date Is Set..."; delete of RCT/00002 (dated 01/01/2027) -> `You Cant Save and Delete This Voucher Becouse Lock Date is = 01/01/2027 ....` with no question first; a new receipt dated 01/01/2027 -> the same text; put back to 04/04/2000 -> "Lock Date Is Set..." | SAME rule and text (inclusive, before the question) |

Lock Date put back note: CO_SET.LOCK_DATE of company 03 was the string `2000-04-04T00:00:00.000Z` before; after putting it back on the screen it is
`2000-04-04` (varchar; same date, different text; no SQL writes allowed, so left so). Companies 01/02 untouched.

### Z14-G364 [G] Purchase edit (web) - a sold tag's weight cannot be changed; the desktop saves it and leaves the tag -1 g in stock
- Severity: medium (data: on the desktop the change makes tag stock wrong; on the web the operator cannot correct a purchase line's tag weight once sold)
- Scenario: Purchase (Gold Purchase 035), Z1 SUPPLIER ONE, ORG WthStk N 2 pcs 20 g touch 92 rate 6000, Esc, tag grid 2 tags 10 g; Save. Sales: sell tag 1. Reopen the purchase (`<`), Rate 6100, tag 1 GrWt 9, Save.
- Desktop (lab build July 2025): saved, no message; BAR_DETL ORG00067 ITM_GWT 9.0; MAIN_STOCK 035 `P + 9.0`, 026 `S - 10.0`; AC_DATA 112,240. The desktop checks a sold tag only on delete (`TR_PURC.cs:13434-13442`) and an item-code change (`:10185`), not a weight change.
- Web: refused with `tag ORG100008 is already issued: its item, pieces and weights cannot be changed or removed` (`web/apps/api/src/modules/purchase/purchaseDesktopRows.ts:204-215`); no desktop-adaptations entry found for it (searched "already issued").
- Decided: WEB-CHANGE; the guard stays and the refusal is in plain words (see Decisions above).
- Plan check: U286 covers the delete refusal only.


## Part 5: Party, Item and Tag Opening in the middle of a year

Desktop working date 10/02/2024 (year 2023-24); web business day 01/01/2027 (year 2026-27).
Saved: desktop Party Opening 000231 (Amount 1000 Dr; Gold 2.000 g t100 Dr; Silver 50.000 g t100 Cr), Item Opening Silver Z14SC 5 pcs 50 g t99.9 rate 1200;
web Party Opening 100203 (same three rows), Item Opening Z14SC (same). Tag Opening mid-year = Part 2 (desk 000/00017, web TOP/00003).

| Figure | Desktop | Web | Result |
|---|---|---|---|
| Party Opening bill rows default date | VchDate **31/03/2023** (year start - 1), whatever the working date | **31/03/2026** | SAME rule |
| Party Opening AC_DATA | book 000, VCH 00000, VCH_DATE 2023-03-31, ENTRY_TIME 2023-03-31 00:00; keys ..000231A02 (A Dr 1000), ..A04 (G '-' 2.000), ..A05 (S '+' 50.000); LD_CODE 00000 | same keys (..100203A02/A04/A05), same values, 2026-03-31 00:00 | SAME |
| Right-hand totals | Opening Amount 1000.00 Dr, Gold 2.000 Dr, Silver 50.000 Cr | same | SAME |
| Item Opening row for a **Pcs Wise** item (Z14SC) | ItmAmt **59940.00** = fine 49.950 x 1200 (Rtype P shown but not used: 5 x 1200 would be 6000) | 59940.00 | SAME (desktop quirk copied; record only) |
| Item Opening stock | ITM_OPBL VCH_NO 'S'; MAIN_STOCK book 000 VCH 'S' ITOBL P + 5/50.000/49.950, VCH/STK_DATE **2023-03-31** | the same, 2026-03-31 | SAME |
| Tag Opening mid-year | dated the voucher date (10/02/2024); Stock Report shows it as Pr on that day | dated 01/01/2027; Pr on that day | SAME |
| Party Opening keyboard | ItType must be G/S/A: "Please insert ItmType  G = Gold S = Silver Or A = Amount and try"; the fine cells are worked from NetWt x Touch (typing in Gold Fine does nothing); the VchNo cell kept only the first letter of `Z14OB1`; Enter on an empty row leaves the grid to the Opening boxes and on to the save | ItType and Cr/Dr are drop-downs; fine from NetWt x Touch; VchNo kept as typed | look/keyboard only (not filed) |

Lab incident (desktop, recorded): while walking the Party Opening with Enter past the last row, the entry was saved (the
two first rows) and the form opened the party help, whose first row (00070 ACCOUNTS FEES A/C) came up in Party Code; nothing
was saved for 00070 (AC_DATA read: no opening rows). I then reopened 000231 and added the silver row; saved "Data Are Saved.".


## Findings table (all parts)
| No. | Kind | Where | One line | Money / data? |
|---|---|---|---|---|
| Z14-G362 | G | Stock Report / MAIN_STOCK | a sale from an approval writes its balancing `+` row as TR_TYPE I on the web (S on the lab desktop), and a Stock Adjust `+` row as I (P on the lab desktop): the day's In / Pr columns differ (ORG In 4/26.000 vs 2/11.000; ORS In 1/50 vs Pr 1/50); closing equal. The March source `Ac_Stock.cs:54`, `:100-121` writes what the web writes: lab build July 2025, for the Mac to check both builds | stock report columns only; closing and tag stock equal |
| Z14-G363 | G | Books seed | Order Cancel book ORC is BOOK_INOUT O / short name SADJ (desktop 081: I / ODCAN; SOR vs SLORD); SL_ORD_ADJ cancel row INOUT_TYPE O, SR_NO 1 (desktop I, 0) | no money effect seen |
| Z14-G364 | G | Purchase edit | a sold tag's weight cannot be changed on the web (refused, lowercase web text); the desktop saves it and leaves the tag -1.000 g in stock. Needs a decision / adaptation entry | data (desktop side); web protects |
| (known) G346 | U | Wh Sales | balance labels before a party / zero balance (Z1) still reproduce | look |

No money or data fault found on the web side (no B-pending). Everything else compared SAME (tables per part above).

## End state
- Desktop: main window, no tab open; **working date put back to 28/12/2026** (ribbon `mMainDt`; it was 10/02/2024 from ~09:35);
  lock released. Windows clock, settings, COL_MAST, books, PRINT_MAST, licence untouched; no SQL writes; nothing printed to paper
  (in-app Print > View only). Desktop vouchers and masters left in place as listed above.
- Web: company 03 Lock Date put back to 04/04/2000 (stored text now `2000-04-04`, before `2000-04-04T00:00:00.000Z`); Daily Rate
  01/01/2027 saved for company 03 (left). Company 01 untouched. No browser left open.
- Prints kept for Z20 stay on the laptop (not in this record).
