# Win(2) real-data replay R6 and desktop answers 24-38 (D7) (23 Dec 2026)

R6: real-data replay of the restored 2024-25 / 2025-26 desktop years against the lab build `main` **1b13efe0** (totals
and counts only). D7: the Mac's desktop questions 24-38 on issue #480 (live Lite NextDm, lab company 01, 2023-24).
Earlier: [R5](WIN2-REALDATA-R5.md), [rounds 10-11](WIN2-VERIFY-11.md).

## Summary

- **R6:** no regression and no new difference: all 678 replayed R24 vouchers and the 3 R25 vouchers have the same
  difference lists as R5. Data Refresh > Account (#554, preview only) on the replayed real years: cash-bank 100 match /
  189 differ (B269), sales 189 differ (older-build leg numbering), wholesale 37 match / 3 unverified (type-13 rows, as
  #554 intends), party-opening 108 match. B269 still unlisted by the oracle; B270 unchanged.
- **D7:** the Mac's retail bill (32) matches the hand figures only with LType N; with the tag's default G the desktop
  charges labour on gross (`TR_SALE.cs:11743`). Credit note (33) as expected except fine 5.000 (Lite stores no touch).
  Deleting a bill whose credit note stays (34) is allowed and leaves the tag in stock twice. Purchase Return (35) sends
  net 10 (Tag Opening stores KR_NET_WT = net). Order Cancel legs (24) exactly as the source. A partial approval return
  (25) closes the whole line and the rest is in no report. A sale imported from an approval (36) writes the tag as `N`.
  Wh Sales (37) as expected. Book 348 (38) blocked (switched off). Group 15 is left out of the Approval party help (26).
  AprBillImg.RPT not installed (27). The bill heading is the book name, the number carries the book serial name, no
  Sales print shows UPI (28). BarPrint10 prints the first 3 stone lines (30).


## Lane R6 (real-data replay)

## REALDATA-R6: real-year replay on main 1b13efe0 (lane R6, 23 Dec 2026)

Aggregates only (counts, table/column names, book codes, anonymous voucher indexes). No party names, phones, addresses, item
text or customer amounts. Lab build `C:\Users\DELL\wt\lab-build\web` at main **1b13efe0** (#552 Sales, #554 Data Refresh /
Balance TrFr / Year Create / openings, #555, #557 vouchers/reports + purchase tag stones, #559, docs #553 / #560), untouched
(`git status` 0 lines); `apps/api/dist` and `packages/core/dist` built 22 Dec 23:57-23:58 after the 23:36 commit (dist contains
##552 `mrpPricedLine`, the TCS day-book row, #554 `applyAll`). Desktop copies R24 (2024-25) and R25 (2025-26) via `replay_ro`
(password by file, never printed). Outputs under `C:\Users\DELL\datacare-lab\realdata\out\` only. No local patch of the oracle.
One new read-only helper: `realdata\scripts\followup-preview.mjs` (previews the #554 Account follow-up steps inside a
transaction that is always rolled back; never apply).

### Step 1: cluster 55497 for 1b13efe0

- Same isolated PG16 cluster (`realdata\pg`, 127.0.0.1:55497), `pg_ctl start -w`.
- `prisma migrate deploy` (URLs from `scripts\pgenv.sh`, never printed): **1 pending applied** (`20261222150000_cash_purchase_account`,
  adds AC_MAST 00050 per company), 79 total, up to date.
- `node scripts\setup-pg.cjs roles` + `verify`: `{ ok: true, rls: true }`; system identifier 7721372530541208104 (unchanged).
- Replay unpatched: `scripts\run-replay.sh R24 2024-2025 out\r24-r6`, `scripts\run-replay.sh R25 2025-2026 out\r25-r6` (no `--book`).

### Step 2: full R24 replay, 1b13efe0 vs R5 (374a9d30)

685 vouchers, **678 replayed**, 214,352 fields compared (same), **3,087 differences** (same). Refusals **7** (same 7 case ids and
reasons). Context load 39,044 rows / 64 tables, 0 refused. Matched exactly **128/678** (same). No build errors. Missing-column set
identical (105), unpaired rows identical (171 desktop / 67 web). The oracle (`integration/replay/lib.mjs`) is unchanged since
374a9d30, so "listed" is classified by the same rules in both runs.

| Family | Vouchers | Replayed | Refused | Matched exactly R5 -> R6 | Differences R5 -> R6 | Listed R6 | Other R5 -> R6 | Clean excl. listed R5 -> R6 | Cases with identical difference list |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| CASH/BANK | 289 | 289 | 0 | 52 -> 52 | 510 -> 510 | 48 | 462 -> 462 | 100 -> 100 | 289/289 |
| CONTRA | 37 | 37 | 0 | 36 -> 36 | 1 -> 1 | 0 | 1 -> 1 | 36 -> 36 | 37/37 |
| FINE JV | 14 | 14 | 0 | 14 -> 14 | 0 -> 0 | 0 | 0 -> 0 | 14 -> 14 | 14/14 |
| WH SALES | 15 | 15 | 0 | 2 -> 2 | 32 -> 32 | 28 | 4 -> 4 | 11 -> 11 | 15/15 |
| SALES ORDER | 42 | 42 | 0 | 7 -> 7 | 36 -> 36 | 36 | 0 -> 0 | 42 -> 42 | 42/42 |
| SALES | 189 | 188 | 1 | 0 -> 0 | 2,259 -> 2,259 | 2,226 | 33 -> 33 | 180 -> 180 | 188/188 |
| PURCHASE | 74 | 74 | 0 | 0 -> 0 | 241 -> 241 | 240 | 1 -> 1 | 50 -> 50 | 74/74 |
| RATE CUT | 25 | 19 | 6 | 17 -> 17 | 8 -> 8 | 8 | 0 -> 0 | 19 -> 19 | 19/19 |
| **Total** | **685** | **678** | **7** | 128 -> **128** | 3,087 -> **3,087** | **2,586** | 501 -> **501** | 452 -> **452** | **678/678** |

("Cases with identical difference list" = `fam-same.mjs`: same tables, row counts, unpaired rows, and every (row, column, desktop,
web) value; fields compared per family identical too.)

#### R25 full replay (3 vouchers)

3 vouchers, 3 replayed, **1,335** fields, **6 differences**, 0 refused, 0 matched exactly: identical to R5 (PURCHASE 1/1 and WH SALES
2/2 identical difference lists; missing columns 20 -> 20).

#### Reach of the new main changes on the real years

- #552 TCS day-book row: R24 0 of 190 sales with TCS_AMT, R25 0 sales: not exercisable.
- #552 MRP pricing (`saleLiteMrp.ts mrpPricedLine` / core `saleMrpPricesRow`): R24 COL_MAST SALES hides Mrp; no SL_DETL /
  MAIN_STOCK / AC_DATA field moved.
- #557 purchase tag stones: R24 PR_IDTL 20 rows in 13 purchases (R25 0), 308 fields compared; same as R5 (PR_IDTL unpaired 13/13
  in 6 vouchers listed, AC_CODE 7 listed, 0 other).
- #552 old gold through a linked purchase, typed tax, rate from item amount: no differing field in any SALES or PURCHASE voucher.

### Step 3: the questions

#### 3.1 Vouchers that matched in R5 and no longer match

**None, in any family.** R24 678/678 and R25 3/3 replayed vouchers have an identical difference list. SALES: matched 0 both runs,
188/188 identical, "other" 33 (same columns: VCH_SRNO 3+3, KR_FINE 1+1, KR_NAME 1, TAG_GWT/TAG_NWT 1+1, TOT_AMT 1, plus the B270
lines). PURCHASE: matched 0 both runs, 74/74 identical, "other" 1 (TAX_DATA.TOT_AMT, B269). WH SALES matched {W13, W14} both runs
(index map `out\r5-wh-index-r24.json`, laptop only).

#### 3.2 B269 (cash day-book code order + purchase tax row 1 TOT_AMT) — **still NOT listed by the oracle**

`git log` 374a9d30..1b13efe0: B269 appears only in the docs PR #560 (plan row added, `[ ]` open). `integration/replay/lib.mjs`
has no change in that range. On 1b13efe0: CASH/BANK ROJ_MEL_DATA.AC_CODE 231 / LD_CODE 231 in 189 vouchers, build 0 / other 231 each;
PURCHASE TAX_DATA.TOT_AMT 1 voucher, other 1. Also checked the later `origin/main` 4b660b56 (not the lab build): #558 adds the
SAL-608 sale day-book LEDR_KEY listing (`SALE_DAY_BOOK_ROLES`) but nothing for B269 either.

#### 3.3 B270 (7 lines) — **unchanged**

SALES SL_DETL.ITM_TOUCH / ITM_WEST_PRC / ITM_FINE 3 / 3 / 3 and MAIN_STOCK.ITM_TOUCH / ITM_FINE 3 / 3 (the same 3 vouchers, book 026);
WH SALES RATE_CUT_ISU.LBR_TYPE 4 (the same 4 lines). Same desktop / web values as R5 (identical difference lists).

### Step 4: Data Refresh > Account check (#554) on the real years, read-only

Driven by `scripts\runacct.sh` (`acct-check.mjs` calls `accountCheck` of `dist/modules/utilities/accountRefresh.js`: check only,
no apply) on the as-stored tenant `replay-oracle`; follow-up steps by `followup-preview.mjs` (preview, rolled back).

| Family | total | match R5 -> R6 | differs R5 -> R6 | unverified R5 -> R6 | Apply available on 1b13efe0 | note |
|---|--:|--:|--:|--:|---|---|
| cash-bank | 289 | 100 -> 100 | 189 -> 189 | 0 | yes | ROJ_MEL_DATA.AC_CODE 231, LD_CODE 231 (B269 / R5-01): an Apply would rewrite those day-book codes into the source order |
| contra | 37 | 37 | 0 | 0 | yes | same |
| fine-jv | 14 | 14 | 0 | 0 | yes | same |
| party-opening | 108 | 108 | 0 | 0 | **yes (new, #554 applyAll)** | same counts |
| sales-order | 42 | 38 | 0 | 4 | **yes (new)** | same |
| wholesale | 40 [R25 2] | 37 [2] | **3 -> 0** [0] | **0 -> 3** [0] | **yes (new)** | #554: the 3 type-13 older-build rows are now "older shape: day-book row 13 as an older desktop build wrote it" (`wholesaleRefresh.ts:290`), so an Apply leaves them alone. Intended. |
| sales | 189 | 0 | 189 | 0 | yes | same (older-build leg numbering, D10) |
| purchase | 51 [R25 1] | 0 [1] | 0 | 51 [0] | yes | same (R4-04) |
| sales-return / order-cancel | 1 / 1 | 0 | 0 | 1 / 1 | no | same |
| purchase-return / wholesale-return | 0 / 0 | - | - | - | no | no voucher |

Follow-up steps of the Account button (#554 `accountFollowUps.ts`), preview only:
- Book types (`data-refresh-book-type`, MS_UPDATE.cs:2347-2348): R24 0 rows, R25 0 rows.
- Voucher remarks (`data-refresh-remarks`, MS_UPDATE.cs:2354-2379, Vch_Remark Ac_Tax.cs:534-760): R24 **196 inserts, 0 updates**
  (CASH_DATA 191 lines, RATE_CUT_DATA 3, SL_DATA 1, CONTRA_DATA 1 of book 078); R25 0. Cause: the R24 database has **no REMARK_DATA
  table at all** (older build; `Invalid object name`), so every remark is missing in the as-stored year; the web rows the replay wrote
  (5, contra book 017) match. 3 more SL_DATA remarks sit in retired books (CUR_USE 'N') and are skipped, as the desktop loop does
  (`BOOK_DATA ... CUR_USE = 'Y'`, MS_UPDATE.cs:2354). Not a desktop/web difference (the desktop refresh would insert the same rows);
  recorded only.

G47 stock check: byte-identical output to R5 in both years (`r24-asstored6-stock.json`, `r25-asstored6-stock.json`).

### Findings

**No new difference since R5.** Every replayed voucher of both real years has the same difference list on 1b13efe0 as on 374a9d30;
the as-stored Account check differs from R5 only in the intended wholesale row-13 reclassification (differs 3 -> unverified 3).

Open rows that still reproduce (not re-filed): **B269** (oracle listing not landed; now more relevant because #554 keeps cash-bank
Apply available, so an Apply on an older-build year rewrites 189 cash vouchers' AC_CODE/LD_CODE), **B270** (7 lines unchanged).

### Coverage
- R24 full replay: done (685 / 678 / 3,087 / 7 refused), identical to R5. R25 full replay: done (3 / 3 / 6 / 0), identical.
- Regressions SALES / PURCHASE / all families: none.
- B269 not listed (still open); B270 unchanged.
- Data Refresh Account check (#554) per family on both years: done read-only; follow-up previews done (rolled back). No Apply.
- Not exercisable on the real years: TCS row (no TCS sale), purchase hallmark legs 16/17, silver fine leg 30, Wh silver legs 07/14.
- Not run: G59 (`--book` run), Balance TrFr / Year Create (never on real data).
- Ahead of the lab build: `origin/main` 4b660b56 (#558) changes sale day-book row codes (`shared/rojmel.ts`) with an oracle listing
  (SAL-608); the next real-data round should replay it (SALES ROJ_MEL_DATA LEDR_KEY expected listed, not "other").

### Wrap-up
Cluster 55497 stopped (`pg_ctl stop -m fast`). Lab build untouched (`git status` 0 lines). No browser, no desktop GUI. Read-only SQL
only on R24 / R25 (replay_ro). Nothing written to 55470, the desktop, `C:\DataCareNextS\SqlData\` or any repo. Outputs:
`realdata\out\r24-r6`, `r25-r6`, `r24-asstored6`, `r25-asstored6`, `out\r24-r5-split.json`, `out\r24-r6-split.json`,
`out\r24-r5-mc.txt`, `out\r24-r6-mc.txt`; logs `realdata\out-r24-r6.log`, `out-r25-r6.log`, `out-r24-asstored6.log`,
`out-r25-asstored6.log`, `r24-asstored6-*`, `r25-asstored6-*`.

## Lane D7 (desktop answers 24-38)

## D7: desktop answers for the Mac (#480 questions 32-38, 24-30: retail bill with old gold/card/UPI, credit note, delete with credit note, Purchase Return tag net, Order Cancel legs, partial Approval Rtn, approval-tag sale, Wh Sales fine, Debit Note GST, approval tag help, AprBillImg, print heading, Mrp, BarPrint10 stones)

Desktop: NextDm Lite (`HDD_MAST.REF_NO = 'L'`), company 01, 2023-24, voucher dates 15/12/2023 unless said. Lane D7, 22-23 Dec 2026.
Source authority: `unified/src/csharp/DataCareNext/` (Jun 2026). Screenshots `evidence\desktop\D7-*.png`. SQL read-only via
`scripts\sql-desktop.ps1 Next23`. Helper `lanes\D7\d.py` (copy of D5's). No UIA tree walk.

### Short answers

| # | Question | Mac expected | Desktop measured | Source |
|---|---|---|---|---|
| 32 | Retail bill 026: tag 5.5/5, rate 6600, labour 500/g, GST 3 %, old gold 2 g 80 % 9600, cash 5000, card 3000, UPI 2000 | net 35,500, tax 1,065, total 36,565, credit left 16,965, fine out 5.000 | **Same, but only with LType N.** Rate is **per gram of NetWt** (5 × 6600 = 33000). With the tag's default **LType G labour is on GrWt**: 5.5 × 500 = 2750 → net 35,750 / tax 1,072.50 / total 36,822. Changed LType to N: **35,500 / 1,065 / 36,565, Os 16,965**, MAIN_STOCK fine out **5.000**. Old gold only via the 043 URD tab (9600 = 2 × 80 % × 6000); **no old-gold leg in the sale's AC_DATA** — it is the URD purchase's `00010 Dr / party Cr 9600`; URD WITH_STOCK N, no MAIN_STOCK. UPI via F1 panel → UPI_DATA + legs `00075 Dr / party Cr 2000`; SL_DATA CASH 5000, UPI 2000, CARD 3000 | `TR_SALE.cs:11710-11747` (N/G), `:18554` (F1 UPI), `:15236-15253` (save), `:19379-19390` (Os) |
| 33 | Credit Note 346 for that bill | 35,500 + 1,065, tag back fine 4.600 | **35,500 + 1,065 = 36,565** (Sale Bill import, `All Sales Tag In This Voucher Import?`); RTN_NET 35500, TAX 1065, TAX_DATA `-`; AC_DATA party Cr 35500 / 00003 Dr, party Cr 1065 / 00085 Dr; tag back **fine 5.000** (lab tag has no touch; 4.600 needs touch 92, not typeable on Lite). New BAR_DETL row for the tag (new VCH_SRNO, KR_NET_WT 0) | `TR_SALE_RTN.cs:16521-16700`, `:14975` |
| 34 | Delete the bill while the credit note stays | allowed? tag twice? (no check, TR_SALE.cs:16113-16330) | **Allowed**, `Delete Success.`, no warning; the linked URD 043 is deleted too; credit note kept (ISU_NO → deleted bill). **Tag in stock twice**: MAIN_STOCK `000 +` and `346 +`, a new sale's tag help lists ORG00018 **twice** | `TR_SALE.cs:16299-16388` (only lock date / rights), `:16345-16356` (linked URD) |
| 35 | Purchase Return of a 10.5 / 10 tag | source → 10.5? | **Net 10.000, Fine 10.000 out** (GrWt 10.5, OthWt 0.5). The source does read KR_NET_WT, but Tag Opening stores **KR_NET_WT = NetWt** (10). 10.5 would need KR_NET_WT = gross; a credit-note re-tag has KR_NET_WT **0** | `TR_KR_ISU.cs:3420-3427`, `TR_TAG_OPBL.cs:10976-10986`, `TR_PURC.cs:13368` |
| 24 | Order Cancel legs | (a) Dr/Cr 1500; (b) 1100 + (−100); (c) (−200) + 1200 | **Exactly as the Mac's source reading**: (a) AdjAmt 1500 > advance 1000 accepted silently, party Dr 1500 / cash Cr 1500; (b) Paid 1100: Dr/Cr 1100 + party Dr −100 / 00042 Cr −100; (c) Paid −200: Dr/Cr −200 + Dr/Cr 1200 (00042 KASAR AVAK A/C). Negatives stay negative, not swapped | `Ac_Ledr.cs:930-936`, `TR_SL_ORD_ADJ.cs:3553-3557` |
| 25 | Partial Approval Rtn 4 of 10 g | issue line closed in full? 6 g offered? in report? | **Closed in full** (ISU_REC Y after 4 g); the 6 g is **not offered** again and **no report shows it** (Approval Panding lists only the other tag; Approval InOut shows the 10 g issue as In 1 / Panding −); MAIN_STOCK keeps 6 g out | `TR_APR_ISU.cs:6414` |
| 36 | Sale of a tag out on approval | one bill writes approval return + sale? | **Yes, both rows in MAIN_STOCK** (`+` and `-`, TR_TYPE S) — **but under TAG_NO `N`**: the Apr-No import leaves TagNo empty, SL_DETL TAG_NO `N`; ORG00021 stays `-1` (out on approval) in tag stock, BAR_DETL APR_ISU stays Y; APR issue line closed | measured; import path not traced |
| 37 | Wh Sales 6.5/6, fine 5.52, 3 fine rec, 1 fine cut at 7200 | party owes 7,200 and 1.52 fine | **Same**: party `8740 Dr` (= 1540 + 7200), `1.520 Dr Gold`; RATE_CUT_DATA DR_AMT 7200, CR_FINE 1, FINE_RATE 7200, SL_FINE 5.52, PR_FINE 3; AC_DATA party Dr 7200 with FINE 1 `+` / 00003 Cr 7200; fine 5.52 `-`; fine 3 `+` (LD 00008) | `TR_WH_SALE.cs` (Ac Fine Cr / Ac Amt Dr fields) |
| 38 | Purchase Return GST in book 348 | ledger + GST rows | **BLOCKED**: 348 Debit Note is CUR_USE N, no menu, **no BOOK_DETL rows**. Source: TAX_DATA SGST+CGST (TAX_AMT/2 each, local) or IGST, **TAX_SIGN `+`**, TRAN_TYPE P; AC_DATA party Dr TOT, purchase a/c Cr NET, **one tax leg TAX_MAST(SR 0).TAX_AC (00085) Cr TAX_AMT**, plus cash/card/cheque/kasar/rof and fine legs | `Ac_Tax.cs:229-250`, `Ac_Ledr.cs:481-560`, `TR_KR_ISU.cs:5247-5270` |
| 26 | Approval tag helps with DESIGN_HELP Y; party help excludes group 15? | — | DESIGN_HELP is **N** here (not changed) → Y by source: **DesignNo first, TagNo second**, same rows. Measured N layouts (Isu: TagNo, DesignNo, ItName, ItCode, DesignNoL, GrWt, NetWt; Rtn: + Mrp, IsuNo, IsuYear, IsuBook, IsuSrNo). **Group 15 excluded: yes** (00019 DEPOSIT TELEPHONE A/C. missing) | `TR_APR_ISU.cs:4754-4793`, `:4947-4980`, `:7381/7389` |
| 27 | AprBillImg.RPT in the install? | — | **No.** Only `Report\AprBill.rpt` (115,455 bytes); not in 2020 install or rpt_xml. APR_IMG_PRINT = N → AprBill is used | `TR_APR_ISU.cs:6742`, `:6766-6772` |
| 28 | SAL-676 heading / prefix / UPI line | — | Heading = BOOK_NAME **`Gold Tax Invoice`**; number = BOOK_SR_NAME-VCH_NO **`T1-00013`** (+ ` / Ref No : <BILL_NO>`); **no UPI line on any Sales print** (UPI_AMT UseCount 0; Cash prints CASH_AMT only) | `SalesBillA4Gst.xml` L747-752, L195, L677-680 |
| 29 | Mrp shown | BLOCKED | **BLOCKED** (COL_MAST SALES Mrp N; no throwaway company). Hidden col 30 still gets BAR_DETL.ITM_MRP on every tag pick and prices the row (D5 Q16) | `TR_SALE.cs:8939`, `:12144`, `:12613`, `:11249` |
| 30 | BarPrint10, tag with ≥ 5 stones | web prints first 3 | **First 3 stone lines in entry order print** (`SN / 10`, `SN / 20`, `SN / 30` of 10..60); lines 4-6 cut, label does not grow. Line = stone code / **amount** | `BarPrint10.xml` L72, L68, L415-421 |

#### Possible web differences (desktop facts; web not run in this lane)
- Q32: LType **G = labour × GrWt**, N = × NetWt; a tag's default LType G makes 5.5 g × 500 = 2750, not 2500 (`TR_SALE.cs:11710-11747`).
- Q32: old gold on a tax bill is a separate 043 URD purchase (own AC_DATA, no stock); the sale itself has no old-gold leg; UPI goes to UPI_DATA + bank legs (`TR_SALE.cs:15253`, `:15844-15869`).
- Q33: an imported Credit Note carries the tax (RTN_NET_AMT, TAX_DATA `-`) and creates a new BAR_DETL row (new VCH_SRNO, KR_NET_WT 0).
- Q34: deleting a bill with a credit note is allowed and leaves the tag in stock twice; the web should decide whether to block (desktop does not).
- Q35: Purchase Return Net/Fine = KR_NET_WT/KR_FINE; equals net for Tag Opening tags, 0 for credit-note re-tags.
- Q24: Order Cancel accepts AdjAmt > advance and writes negative legs as negative amounts.
- Q25: partial approval return closes the whole issue line; remaining weight vanishes from every approval screen and report.
- Q36: approval import into a sale saves TAG_NO `N` and leaves the tag "on approval" in tag stock.
- Q28: no UPI line on the bill print.

### Data set-up: Tag Opening 000/00008 (lock 23:11-23:23)

Master > Tag Opening, Vch 00008, date 01/12/2023, It Type Gold, five ORG tags typed row by row (ItCode `ORG` Enter, TagNo auto,
Counter 001, Pcs 1, GrWt, Enter goes to the stone grid ItCode, Enter on the empty stone cell back to LsWt, LsWt, Enter to the
row end). Saved (Print Menu). Rows (BAR_DETL, SQL):

| SR | Tag | GrWt | LsWt (ITM_OTH_WT) | NetWt | FINE | KR_OTH_WT | KR_NET_WT | for |
|---|---|---|---|---|---|---|---|---|
| 1 | ORG00018 | 5.500 | 0.500 | 5.000 | 5 | 0 | 5 | Q32/33 |
| 2 | ORG00019 | 10.500 | 0.500 | 10.000 | 10 | 0 | 10 | Q35 |
| 3 | ORG00020 | 6.500 | 0.500 | 6.000 | 6 | 0 | 6 | Q37 |
| 4 | ORG00021 | 3.000 | 0 | 3.000 | 3 | 0 | 3 | Q36 |
| 5 | ORG00022 | 5.000 | 0 | 5.000 | 5 | 0 | 5 | Q30: 6 stone lines SN 1 pc, weights 0.1-0.6, rate 0 (BAR_IDTL ISR_NO 1-6) |

Stone weights did not reduce the tag's LsWt/NetWt (no LessWt flag on the stone rows). Screens [`D7-t3.png`](../evidence/desktop/D7-t3.png) (open), [`D7-t7.png`](../evidence/desktop/D7-t7.png)
(LsWt 0.5 → NetWt 5.000), [`D7-t13.png`](../evidence/desktop/D7-t13.png) (stones), [`D7-t14.png`](../evidence/desktop/D7-t14.png), [`D7-t16.png`](../evidence/desktop/D7-t16.png) (saved, Print Menu).

### Q32: retail bill, Gold Tax Invoice 026/00013 (lock 23:25-)

Tran 1 > Sales > `Gold Tax Invoice`, Vch 00013, 15/12/2023, Ref `D7S32`, party 000203 C1 RAMESH (balance before `50422.00 : Dr Amt`).
TagNo `ORG00018` Enter → NextImage .NET box (`Cannot open database "NextImage"`, [`D7-s5.png`](../evidence/desktop/D7-s5.png)) → Continue. Row: ORG, Pcs 1,
GrWt 5.500, LsWt 0.500, NetWt 5.000, LType **G** (tag default). Walk TagNo → ItCode → Print Name → Design → Size → HuId → Pcs →
GrWt → stone grid → NetWt → RtWith → ItRate.
- ItRate `6600` → ItAmt **33000.00** = NetWt 5 × 6600: **the rate is per gram on net weight** (not per 10 g).
- LbrRate `500` with LType **G** → LbrAmt **2750.00** (= GrWt 5.5 × 500), Net 35750, tax 1072.50, total 36822 ([`D7-s6.png`](../evidence/desktop/D7-s6.png)).
  LType G is labour on **gross** weight (`TR_SALE.cs:11743-11747` G uses col 12 GrWt; N uses col 14 NetWt, `:11710-11729`).
  **Changed to keep the Mac's figures: LType `N`** → LbrAmt 2500.00, Net 35500.00, Tax `GST 3% 3.00` 1065.00, Total 36565.00 ([`D7-s7.png`](../evidence/desktop/D7-s7.png)).
- Card Amt cell `3000` Enter → cursor to the card's account cell, Enter → help `AcName | AcCode | GrName` (BANK A/C 00075, CARD A/C
  00040, [`D7-s9.png`](../evidence/desktop/D7-s9.png)) → CARD A/C.
- Old Gold Amt cell `9600` Enter → a **second tab `Purchase 2` = Gold URD Purchase (043)** opens, Vch 00004, party C1 RAMESH,
  `Sl Bil No 00013 / 026` ([`D7-s10.png`](../evidence/desktop/D7-s10.png)). At that moment a **temporary PR_DATA header 043/00004 is already written** (NET_AMT 1,
  date = system date 21/12/2026, VCH_DESC `Urd Vch Save Whout Detail...Sl bill Book 026 and Voucher is 00013 This Is a Tamp
  Voucher...`, SQL); Enter on its Vch No reloads that temp voucher ([`D7-u6.png`](../evidence/desktop/D7-u6.png)). Entered: date 15/12/2023, OG (help
  `ItemName | ItCode | Group`, [`D7-u1.png`](../evidence/desktop/D7-u1.png)), GrWt 2, NetWt 2.000, Touch 80 → Fine 1.600, Rate 6000 → ItAmt **9600.00** (rate per fine
  gram), Net/Total 9600 ([`D7-u7.png`](../evidence/desktop/D7-u7.png)). Save → `Old Gold Purchase Print... ?` → No → back on the sale with Old Gold `2.000 / 9600.00`
  ([`D7-s11.png`](../evidence/desktop/D7-s11.png)).
- UPI: on `Upi / Cash Amt` col 1, **F1** opens the UPI panel `Sr. | AcCode | Upi Bank Name | UpiType | Upi Id | UpiAmt`
  ([`D7-s12.png`](../evidence/desktop/D7-s12.png); `TR_SALE.cs:18554-18563`). AcCode `00075` → BANK A/C. **UpiType cannot be passed by Enter on this lab**:
  UPI_DATA is empty, so any typed type opens an **empty** help ([`D7-s14.png`](../evidence/desktop/D7-s14.png)) and Enter loops (`TR_SALE.cs:7035-7062`); I clicked
  the UpiAmt cell instead, `2000` Enter → row 2; Enter on the empty AcCode closes the panel; `Upi / Cash Amt` shows **2000.00** in
  col 1 ([`D7-s17.png`](../evidence/desktop/D7-s17.png)).
- Cash: `Upi / Cash Amt` col 3 `5000` → **Os Amt 16965.00**, party `67387.00 : Dr Amt` ([`D7-s18.png`](../evidence/desktop/D7-s18.png)). Save → Print Menu → Exit.

Screen totals = Mac: Net 35,500, Tax 1,065, Total 36,565, Os (credit left) **16,965**.

Saved (SQL):
- SL_DATA 026/00013: NET 35500, TAX_CODE 10, TAX_PRC 3, TAX 1065 (CGST 532.5, SGST 532.5), TOT 36565, **CASH_AMT 5000, UPI_AMT 2000,
  CARD_AMT 3000, CARD_AC 00040, OLD_GL 2, OLD_GL_AMT 9600, BILL_OS 16965**, LBR_AMT 2500.
- SL_DETL SR 1: TAG ORG00018, ITM_PCS 1, GWT 5.5, OTH_WT 0.5, NWT 5, **ITM_FINE 5**, ITM_RATE 6600, ITM_AMT 33000, LBR_TYPE N,
  LBR_RATE 500, LBR_AMT 2500, NET/TOT 35500, IT_TAX_AMT 1065, TAG_GWT 5.5, TAG_NWT 5, **KR_NET_WT 5.5** (gross), KR_FINE 5. No stone rows.
- UPI_DATA: 026/00013 SR 1, UPI_AC_CODE 00075 BANK A/C, UPI_AMT 2000, UPI_TYPE `GPAY` (typed text kept), UPI_ID empty.
- TAX_DATA: SGST 1.5 % 532.5 and CGST 1.5 % 532.5 on 35500, TOT 36565, TAX_SIGN `+`.
- AC_DATA 026/00013 (all IT_TYPE A, FINE_WT 0):

| LEDR_KEY end | AC_CODE | LD_CODE | Dr | Cr |
|---|---|---|---|---|
| 01 | 000203 party | 00003 | 36565 | 0 |
| 08 | 00003 SALES GOLD | 000203 | 0 | 35500 |
| 09 | 00085 GST TAX | 000203 | 0 | 1065 |
| 17 | 000203 | 00040 | 0 | 3000 |
| 18 | 00040 CARD A/C | 000203 | 3000 | 0 |
| 25 | 000203 | 00001 | 0 | 5000 |
| 26 | 00001 CASH | 000203 | 5000 | 0 |
| 36 `1` | 000203 | 00075 | 0 | 2000 |
| 37 `1` | 00075 BANK A/C (UPI) | 000203 | 2000 | 0 |

  **No old-gold leg in the sale.** The old gold is booked by the URD purchase 043/00004: AC_DATA `000203 Cr 9600 / 00010 Dr 9600`;
  PR_DATA NET/TOT 9600, BILL_OS 9600, SL_BILL_NO 00013 / 026; PR_DETL OG GWT 2, NWT 2, TOUCH 80, FINE 1.6, RATE 6000, AMT 9600,
  **WITH_STOCK N** and **no MAIN_STOCK row** (the old gold does not enter stock; D4's 043/00003 is the same, while lab 043/00001-2 with
  WITH_STOCK Y have one). Party net = 36565 − 3000 − 5000 − 2000 − 9600 = 16965 Dr.
- MAIN_STOCK 026/00013: ORG00018 `-` (TR_TYPE S), PCS 1, GWT 5.5, NWT 5, **ITM_FINE 5.000** (= Mac's stock fine out 5.000), RATE 6600,
  AMT 33000, LBR 2500, NET 35500, KR_NWT 5.5, VCH_SRNO of the tag.
- Tag Stock: ORG00018 out (MAIN_STOCK +1 Tag Opening, −1 sale).

### Q33: Credit Note 346/00002 for that bill

Sales Return > `Credit Note` (help Credit Note / Sales Return), Vch 00002, 15/12/2023. Clicked `Sale Bill`, Enter → help
`VchNo | VchDate | PartyName | Book | BillAmt` ([`D7-c4.png`](../evidence/desktop/D7-c4.png)) → 00013 → fields `00013 | 2023-2024 | 026`; Enter → box
**`All Sales Tag In This Voucher Import?`** ([`D7-c6.png`](../evidence/desktop/D7-c6.png)) → Yes. Party 000203 filled; the tag lands in the **lower (Receive) grid**:
ORG, ORG00018, Counter 001, Pcs 1, 5.500 / 0.500 / 5.000, Rate 6600, ItAmt 33000, LType N ([`D7-c7.png`](../evidence/desktop/D7-c7.png)). Totals (Payment column):
**Net 35500.00, Sale Tax GST 3% 1065.00, Total 36565.00, Os 36565.00**; Ac Cr Amt 35500.00, `36565.00 : Cr Amt`. Saved → Print Menu → Exit.

Saved:
- SL_DATA 346/00002: NET_AMT 0, **RTN_NET_AMT 35500, TAX_AMT 1065** (CGST/SGST 532.5), **RTN_TOT_AMT 36565, RTN_BILL_OS 36565**,
  ISU_NO 00013 / ISU_DBCD 026 / ISU_YRCD 2023-2024. (Unlike D5's typed credit note, the imported one carries tax.)
- SL_DETL: **no row**; SL_DETL_RTN SR 1: ORG00018, GWT 5.5, OTH 0.5, NWT 5, **FINE 5**, RATE 6600, AMT 33000, LBR N 500 / 2500, NET 35500,
  **new VCH_SRNO 103121523451**.
- TAX_DATA: SGST and CGST 532.5 on 35500, TOT 36565, **TAX_SIGN `-`**.
- AC_DATA: `000203 Cr 35500 / 00003 Dr 35500` (key 01/02 `1`), `000203 Cr 1065 / 00085 Dr 1065` (key 12/13). No cash/old-gold legs.
- MAIN_STOCK 346/00002: ORG00018 `+` TR_TYPE I, PCS 1, 5.5 / 5, **ITM_FINE 5.000**, NET 35500, KR_NWT 5, new VCH_SRNO.
- BAR_DETL: a **second ORG00018 row** (CO_BOOK 346, VCH_SRNO 103121523451, 5.5 / 5 / fine 5, KR_NET_WT 0) next to the Tag Opening row.
- Fine back **5.000, not 4.600**: on this lab the tag has no touch (Lite hides Touch; FINE = NetWt). 4.600 would need touch 92 (5 × 0.92),
  which cannot be typed on Lite (D4 Q4).

### Q34: delete the bill while the credit note stays (lock 23:51-23:57)

Sales > Gold Tax Invoice, `<` loads 026/00013 (NextImage box → Continue, [`D7-d2.png`](../evidence/desktop/D7-d2.png)) → **Delete** → `Are You Sure To Delete This
Voucher now?` ([`D7-d3.png`](../evidence/desktop/D7-d3.png)) → Yes → **`Delete Success.`** ([`D7-d4.png`](../evidence/desktop/D7-d4.png)) → OK. **No check for the credit note 346/00002** that imported it.
- Gone: SL_DATA/SL_DETL/AC_DATA/TAX_DATA/UPI_DATA/MAIN_STOCK of 026/00013, **and the linked URD purchase 043/00004** (PR_DATA, PR_DETL,
  AC_DATA) — Delete looks up `PR_DATA WHERE SL_BILL_NO = vch` and deletes it (`TR_SALE.cs:16345-16356`). DELETE_DATA gets two rows for
  026/00013 (VCH_VAL_DR 36565 / CR 17600, and 35500 / 0).
- Kept: credit note 346/00002 with ISU_NO 00013 still pointing at the deleted bill; its AC_DATA (party Cr 35500 + 1065) and TAX_DATA (`-`).
- Screen then offers Vch No **00013** again ([`D7-d5.png`](../evidence/desktop/D7-d5.png)).
- **The tag now stands in stock twice**: MAIN_STOCK ORG00018 = `000/00008 +` (VCH_SRNO 100612000021) and `346/00002 +` (VCH_SRNO
  103121523451), no `-`. A new sale's TagNo `ORG00018` Enter shows a help with **two ORG00018 rows** (5.500 / 5.000 each, [`D7-d6.png`](../evidence/desktop/D7-d6.png));
  picking one fills LType N, LbrRate 500, LbrAmt 2500 (the credit note's BAR_DETL row carries the sale labour) ([`D7-d8.png`](../evidence/desktop/D7-d8.png); cancelled, not saved).
- Source: `BtnDelete_Click` `TR_SALE.cs:16299-16388` checks only the lock date (:16306) and user rights (:16310), then deletes; no
  look-up of SL_DATA.ISU_NO / SL_DETL_RTN. Party ledger: the credit note's Cr 36565 now stands without the bill's Dr 36565.

### Q35: Purchase Return of a tag 10.5 gross / 10 net — 048/00005 (lock 23:58-00:03)

Purchase Rtn > `Purchase Return Gold` (048), Vch 00005, 15/12/2023, Ref `D7Q35`, party 000202 C3 SURESH (`6110.00 : Dr Amt`,
`12.750 : Cr Gold`). TagNo `ORG00019` Enter (tag from my Tag Opening: GrWt 10.5, LsWt 0.5, NetWt 10, BAR_DETL KR_OTH_WT 0,
**KR_NET_WT 10**, KR_FINE 10) → row ORG, Counter 001, Pcs 1, **GrWt 10.500, OthWt 0.500, NetWt 10.000**, Touch 0.00, West 0.00,
**Fine 10.000** ([`D7-p4.png`](../evidence/desktop/D7-p4.png)); Enter walk to row 2 changes nothing ([`D7-p6.png`](../evidence/desktop/D7-p6.png); gold balance shown `2.750 : Cr Gold`). Saved → Print Menu → Exit.
- PR_DETL 048/00005 SR 1: TAG ORG00019, PCS 1, **GWT 10.5, OTH_WT 0.5, NWT 10, FINE 10**, amounts 0, WITH_STOCK Y, VCH_SRNO 100312000022.
- MAIN_STOCK: ORG00019 `-` TR_TYPE O, 10.5 / **10**, **ITM_FINE 10**, KR_NWT 10. Tag out of stock.
- AC_DATA: one fine leg `000202 / LD 00008, DR 0, CR 0, FINE_WT 10, IT_TYPE G, SIGN -` (party gold 12.750 Cr → 2.750 Cr).
- PR_DATA: amounts 0 (no rate typed).

**Answer: Net 10.000 and Fine 10.000 go out for this tag** — the source does read the karigar net (`TR_KR_ISU.cs:3420-3427` PURC RETURN:
col 8 ← KR_OTH_WT, col 9 ← KR_NET_WT, col 15 ← KR_FINE), but **KR_NET_WT is the net (10), not the gross**, on a Tag Opening tag:
Tag Opening saves `KR_NET_WT = NetWt` when KrNwt is empty (`TR_TAG_OPBL.cs:10976-10986`; KrNwt is hidden on Lite, COL_MAST TAG_DETL
`KrNwt` N). So 10.5 appears only where KR_NET_WT holds the gross. Where KR_NET_WT comes from elsewhere:
- Purchase tag grid: `KR_NET_WT = mSG2 col 15` (KrNwt of that grid, `TR_PURC.cs:13368`); lab 041 tags have KR_NET_WT = net (ORG00004 10,
  ORG00005 5.5), but D5's ORG00017 after its weight edit has KR_NET_WT 0.
- **Credit-note re-tag: KR_NET_WT 0** (`TR_SALE_RTN.cs:14975` col 34; measured on ORG00018's 346 row in Q33). Such a tag would come
  into Purchase Return with **NetWt 0.000** (and KR_FINE as saved) — not measured.
- OthWt showed 0.500 although KR_OTH_WT is 0 (the row's OthWt is shown as Gr − Net after the walk; saved ITM_OTH_WT 0.5).

### Q24: Order Cancel legs (lock 00:03-00:13)

Three fresh Sales Orders (Tran 1 > Sales Order), 15/12/2023, party 000203 C1 RAMESH, ORG 1 pc 1.000 g × 6000 = 6000, DelDate 20/12/2023,
`Upi / Cash Amt` 1000 → Tot Adv 1000, Panding 5000 ([`D7-o7.png`](../evidence/desktop/D7-o7.png), [`D7-o8D7O24C.png`](../evidence/desktop/D7-o8D7O24C.png)): **020/00006 (D7O24A), 00007 (D7O24B), 00008 (D7O24C)**,
each SL_ORD_ADJ `020 + 1000`. Other > **Order Cancel** (book 081), Vch date 15/12/2023, OrdNo Enter → help
`PartyName | AcCode | VchNo | OrderDt | Amount | AdjAmt | Year | Book` ([`D7-o10.png`](../evidence/desktop/D7-o10.png)). Grid `OrdNo | AcCode | Ac Name | It Desc | OrdAmt |
AdjAmt | KsarAmt | PaidAmt | PaiidAc | Paid Ac Name`, PaiidAc defaults to 00001 CASH ON HAND; AdjAmt defaults to OrdAmt 1000.00 ([`D7-o12.png`](../evidence/desktop/D7-o12.png)).
PaidAmt = AdjAmt − KsarAmt on screen. Each saved → Print Menu → Exit.

| case | voucher | screen | SL_ORD_ADJ (081, ORD_SIGN `-`) | AC_DATA (LEDR_KEY suffix: AC_CODE / LD_CODE Dr / Cr) |
|---|---|---|---|---|
| (a) order 00006, AdjAmt **1500** (> advance 1000) | 081/00003 | **accepted, no message**; Ksar 0.00, Paid 1500.00 ([`D7-o13.png`](../evidence/desktop/D7-o13.png)) | ORD_BAL_AMT 1000, ORD_AMT 1500, PAID_AC 00001, PAID 1500, KASAR 0 | 001: 000203 / 00001 **Dr 1500**; 002: 00001 / 000203 **Cr 1500** |
| (b) order 00007, AdjAmt 1000, Ksar **-100** | 081/00004 | Paid **1100.00** ([`D7-o15.png`](../evidence/desktop/D7-o15.png)) | ORD_AMT 1000, PAID 1100, KASAR -100 | 001: 000203 Dr 1100; 002: 00001 Cr 1100; 003: 000203 / 00042 **Dr -100**; 004: 00042 KASAR AVAK A/C / 000203 **Cr -100** |
| (c) order 00008, AdjAmt 1000, Ksar **1200** | 081/00005 | Paid **-200.00** ([`D7-o16.png`](../evidence/desktop/D7-o16.png)) | ORD_AMT 1000, PAID -200, KASAR 1200 | 001: 000203 **Dr -200**; 002: 00001 **Cr -200**; 003: 000203 / 00042 **Dr 1200**; 004: 00042 / 000203 **Cr 1200** |

All IT_TYPE A, no fine. **= the Mac's source reading** (Ac_Ledr `Order_Adj_Ledr` `Ac_Ledr.cs:930-936`: party Dr PAID_AMT / PAID_AC Cr,
party Dr KASAR_AMT / 00042 Cr, rows only `PAID_AMT <> 0` / `KASAR_AMT <> 0`; negative amounts are written as negative Dr/Cr, not
swapped). Save: PAID_AMT = col 8, KASAR_AMT = col 7, ORD_AMT = AdjAmt, ORD_BAL_AMT = OrdAmt (`TR_SL_ORD_ADJ.cs:3553-3557`). After (a) the
order 00006 left the Order Cancel help (net +1000 − 1500); (a) pays out 1500 cash against a 1000 advance with no warning.

### Q25: partial Approval Rtn (lock 00:15-00:25)

Tran 2 > Approval Isu (018), **Vch 00005**, 15/12/2023, party 000203 C1 RAMESH. Enter on the empty TagNo opens the stock tag help
(Esc keeps the cursor on TagNo); a loose line needs a **click on the ItCode cell**: ItCode `ORG` → Pcs 1, GrWt `10` → NetWt 10.000,
Fine 10.000 ([`D7-a10.png`](../evidence/desktop/D7-a10.png)). Saved. (Approval Isu **Vch 00006** for Q36: TagNo `ORG00021` 3.000 g, [`D7-a11.png`](../evidence/desktop/D7-a11.png).)

Approval Rtn (019) Vch 00005, 15/12/2023, party 000203, Enter on empty TagNo → help of the party's open issue lines
`TagNo | DesignNo | ItName | ItCode | GrWt | NetWt | Mrp | IsuNo | IsuYear | IsuBook | IsuSrNo`: `N ... 10.000 10.000 00005 018 1`
and `ORG00021 3.000 00006 018 1` ([`D7-r2.png`](../evidence/desktop/D7-r2.png)). Picked the N line → row `N | ORG | 1 | 0.000` ([`D7-r7.png`](../evidence/desktop/D7-r7.png)); an Enter right after the pick
fills row 1 with the full 10.000 and jumps to row 2, where the next Enter re-opens the help and picking again gives **`Duplicate Tag No`**
([`D7-r4.png`](../evidence/desktop/D7-r4.png); cancelled and redone). Clicked GrWt, `4` Enter → stone grid → NetWt 4.000, Fine 4.000 ([`D7-r9.png`](../evidence/desktop/D7-r9.png)). Saved → Print Menu → Exit.

- APR_DETL 019/00005 SR 1: TAG `N`, ORG, GWT 4, NWT 4, FINE 4, ISU_NO 00005 / ISU_DBCD 018 / ISU_SRNO 1.
- **APR_DETL 018/00005 SR 1 (10 g issue line): ISU_REC = 'Y'**, ADJ_GWT/ADJ_NWT 0 — the issue line is closed in full by a 4 g return.
- MAIN_STOCK: `018/00005 N ORG - 10/10/10` and `019/00005 N ORG + 4/4/4` → 6 g stays out of stock with no open document.
- Next Approval Rtn for the same party: the help lists **only ORG00021** — the other 6.000 g is no longer offered ([`D7-r10.png`](../evidence/desktop/D7-r10.png)).
- Reports > Approval Rpt, party 000203, 01/01/2010-21/12/2026:
  - **Approval Panding** (Crystal preview, title `Approval In Out Report`) lists only `00006 15/12/2023 ORG00021 ORG GOLD ORNAMETNS 1 3.000
    3.000 0.00 1` ([`D7-rp3.png`](../evidence/desktop/D7-rp3.png)) — **the 6.000 g is not listed**.
  - **Approval InOut**: `00005 15/12/2023 N GOLD ORNAMETNS 1 10.000 10.000 0.00 Out 1 In 1 Panding -` (plus ORG00002 00001 and ORG00021) — the
    issue shows as fully returned by piece count ([`D7-rp4.png`](../evidence/desktop/D7-rp4.png)). **No report shows the 6.000 g.**
- Source = Mac's reading: APR RTN save `UPDATE APR_DETL SET ISU_REC = 'Y' ... WHERE ... VCH_NO = B.ISU_NO AND OLD_SRNO = B.ISU_SRNO`
  with no weight comparison (`TR_APR_ISU.cs:6414`).

### Q26: approval tag help / party help (DESIGN_HELP is **N** on this lab → Y not measurable)

CO_SET_NEW company 01 `DESIGN_HELP = N` (also 00), so the Y layout was not changed or measured (settings untouched).
- Measured, N: **Approval Isu** tag help `TagNo | DesignNo | ItName | ItCode | DesignNoL | GrWt | NetWt` (stock tags incl. `N` loose MAIN_STOCK
  rows and two ORG00002 rows, [`D7-a8.png`](../evidence/desktop/D7-a8.png)); **Approval Rtn** tag help `TagNo | DesignNo | ItName | ItCode | GrWt | NetWt | Mrp | IsuNo | IsuYear |
  IsuBook | IsuSrNo`, only that party's open lines ([`D7-r2.png`](../evidence/desktop/D7-r2.png)).
- By source, Y: both helps put **DesignNo first, TagNo second** (`Select A.DESIGN_NO AS DesignNoL, A.TAG_NO AS TagNoL, ...`) and the pick swaps
  them back (`TEXT_ENTRY = ColValue[1]`, design col 8 = ColValue[0]); same rows, same filters. Approval Rtn `TR_APR_ISU.cs:4754-4790`
  (Y :4756, N :4760, pick :4784-4793); Approval Isu `TR_APR_ISU.cs:4947-4980` (Y :4949, N :4953).
- **AIS-009: yes, group 15 is left out** of the Approval Isu party help. Measured: the only group-15 account, `00019 DEPOSIT TELEPHONE A/C.`
  (LOANS AND ADVANCES ASSETS), is missing between `D5 SUPP` and `DEPRECIATION A/C.` in the name-sorted help ([`D7-a6.png`](../evidence/desktop/D7-a6.png); help columns
  `AcName | AcCode | Group | Area | Address | City | Mobile`, [`D7-a2.png`](../evidence/desktop/D7-a2.png)). Source `A.AC_GR <> '15'` (`TR_APR_ISU.cs:7381`, `:7389`); note the
  branch-location query `:7385` adds every account with code < 100 **without** the group filter (other locations only).

### Q36: sale of a tag out on approval — Sales 026/00013 (new; number reused after Q34) (lock 00:26-00:30)

Approval Isu 018/00006 issued ORG00021 (3.000 g) to C1 RAMESH (MAIN_STOCK `018 - ORG00021`, BAR_DETL APR_ISU Y). Sales > Gold Tax Invoice,
Vch 00013, 15/12/2023, Ref `D7S36`, party 000203; **Apr No** Enter → help `VchNo | VchDate | PartyName | TagQty | Year | Book` = only
`00006 15/12/2023 C1 RAMESH 1 2023-2024 018` ([`D7-q36a.png`](../evidence/desktop/D7-q36a.png); the closed loose issue 00005 is not offered) → fields `00006 | 2023-2024 | 018`;
Enter → **`All Approval Tag In This Voucher Import?`** ([`D7-q36b.png`](../evidence/desktop/D7-q36b.png)) → Yes → row ORG, Pcs 1, 3.000 / 0.000 / 3.000, **TagNo cell empty**
([`D7-q36c.png`](../evidence/desktop/D7-q36c.png)). ItRate 6000 → 18000, GST 540, Total 18540 ([`D7-q36d.png`](../evidence/desktop/D7-q36d.png)). Saved → Print Menu → Exit.

- SL_DETL SR 1: **TAG_NO `N`** (not ORG00021), VCH_SRNO 100312000024 (= ORG00021's), GWT/NWT/FINE 3, ISU_NO 00006 / ISU_DBCD 018 / ISU_SRNO 1.
- **MAIN_STOCK 026/00013 has two rows: SR 1 `-` TR_TYPE S and SR 7 `+` TR_TYPE S**, both TAG_NO **`N`**, ORG, 3 / 3 / fine 3, VCH_SRNO of the tag.
  So **yes, one bill writes both the approval return (`+`) and the sale (`-`)** — but under the loose tag `N`, not under ORG00021.
- APR_DETL 018/00006 SR 1 ISU_REC → **Y** (closed); BAR_DETL ORG00021 **APR_ISU stays `Y`**.
- Tag-level stock of ORG00021 after the bill: `000 +`, `018 -` only → the tag still counts as **out on approval**, while item ORG nets 0 for
  this bill (+3 −3 loose). AC_DATA: party Dr 18540 / 00003 Cr 18000 / 00085 Cr 540.
- Not traced to a source line in the time available (the Apr No import path of `TR_SALE.cs`); measured only.

### Q37: Wh Sales 034/00005 (lock 00:30-00:36)

Wh Sales, Vch 00005, 15/12/2023, Item Type Gold, party 000203. (An Esc on Ac Code after its help had closed **closed the whole Wh Sales
form** without a prompt; nothing saved; reopened.) TagNo `ORG00020` Enter → ORG 1 pc 6.500 / OthWt 0.500 / 6.000, Touch 0, Fine 6.000
([`D7-w4.png`](../evidence/desktop/D7-w4.png)); clicked Touch, `92` → **Fine 5.520** ([`D7-w5.png`](../evidence/desktop/D7-w5.png)). Receive grid: ItCode `999` (999 GOLD) GrWt 3 → NetWt 3, Fine 3.000;
`Tot Fine Cr 3.000`, `Os Fine 2.520` ([`D7-w6.png`](../evidence/desktop/D7-w6.png)). **`Ac Fine Cr` `1`** → Tot Fine Cr 4.000, Os Fine 1.520 ([`D7-w7.png`](../evidence/desktop/D7-w7.png)); **`Ac Amt Dr`
`7200`** → **1gm Rate 7200.000**, Received Net Amt 7200.00, Os Amt 7200.00, `7200.00 Rec`; party `8740.00 : Dr Amt` (1540 + 7200),
**`1.520 : Dr Gold`** ([`D7-w8.png`](../evidence/desktop/D7-w8.png)). Saved → Print Menu → Exit. **= Mac: party owes 7,200 and 1.52 fine.**

- RATE_CUT_DATA: DR_AMT 7200, CR_FINE 1, FINE_RATE 7200, RATE_PAR G, SL_FINE 5.52, PR_FINE 3, TOT_FINE_DR 5.52, TOT_FINE_CR 4,
  SL_NET_AMT 7200, SL_TOT_AMT 7200, SL_BILL_OS 7200, CONV_PRC 99.5.
- RATE_CUT_ISU SR 1: ORG00020, PCS 1, GWT 6.5, OTH 0.5, NWT 6, **TOUCH 92, FINE 5.52**, TAG_GWT 6.5, TAG_NWT 6, KR_NET_WT 6, KR_FINE 6.
- AC_DATA: `01: 000203 / 00003 Dr 7200, FINE_WT 1, IT_TYPE G, SIGN +` (amount debit + fine credit of the cut in one leg); `02: 00003 /
  000203 Cr 7200 (A)`; `23: 000203 / 00003 FINE_WT 5.52 G SIGN -` (fine sold); `29: 000203 / 00008 FINE_WT 3 G SIGN +` (fine received).
  Party fine = −5.52 + 3 + 1 = **−1.52** (owes), amount **7200 Dr**.
- MAIN_STOCK: `ORG00020 - S 6.5 / 6 touch 92 fine 5.52`; `N 999 + P 3 / 3 fine 3`.

### Q38: Purchase Return with GST in book 348 — BLOCKED (book not in use on this lab); source answer

BOOK_DATA company 01: `348 Debit Note | CUR_USE N | MAIN_BOOK PURC RETURN | BOOK_TYPE T | BOOK_SR_NAME '' | MENU_NAME ''`; the Purchase Rtn
book help offers only `Purchase Return Gold` (048) and `Purches Return Silver` (049) ([`D7-p1.png`](../evidence/desktop/D7-p1.png)). Turning 348 on is a book setting
(not allowed), and **BOOK_DETL has no rows for 348** (048 has 00008, 00001, 00057, 00041, 00015), so it is not a ready Lite book.
By source, a save in any PURC RETURN book runs `Ac_Ledr.Purc_Rtn_Ledr` and (all but Karigar Issue) `Ac_Tax.Purc_Rtn_GST` (`TR_KR_ISU.cs:5247-5270`):
- TAX_DATA only when `BOOK_TYPE = 'T' AND NET_AMT <> 0` (`Ac_Tax.cs:229-250`): for a local party (`AC_GST_TYPE <> 'I'`) **SR 1 = TAX_MAST
  SR_NO 1 (SGST 1.5 %) TAX_AMT/2 and SR 2 = SR_NO 2 (CGST 1.5 %) TAX_AMT/2**; inter-state SR 3 = IGST full TAX_AMT; TRAN_TYPE `P`,
  **TAX_SIGN `+`**, NET_AMT, DISC_AMT, TOT_AMT of PR_DATA. (So Gstr 3 would add it to outward supplies, D5 Q18.)
- AC_DATA (`Ac_Ledr.cs:481-560`), keys by suffix: `01` party Dr TOT_AMT / LD BOOK_DETL.AC_CODE; `10` (ITM_TYPE A books, per line)
  item PURC_AC Cr NET_AMT or `11` (G/S books) BOOK_DETL account Cr NET_AMT (`12`/`13` split metal and LBR+OTH when MsPurcWithLbr = Y);
  **`14` TAX_MAST(SR_NO 0).TAX_AC Cr TAX_AMT** (code 10 → **00085 GST TAX**, one leg for the whole tax, not per CGST/SGST); `15` TCS;
  `16/17` cheque, `18/19` card, `20/21` cash, `22/23` kasar, `24` round-off; fine legs `25/26` party fine `-` (FINE_WT ITM_FINE (+ OTH_FINE))
  and `27` purchase account `+`. With no BOOK_DETL row for 348 the BOOK_DETL-joined legs (01, 11, 16-24) would get an empty LD/AC code.
- Not measured (no live voucher possible).

### Q27: AprBillImg.RPT (AIS-093) — **not in the live install**

`find C:\DataCareNextS -iname 'aprbill*'` → only **`C:\DataCareNextS\Report\AprBill.rpt` (115,455 bytes, 7 May 2020)**; no AprBillImg in
`C:\DataCareNextS`, `C:\DataCareNextS-2020\Report` (AprBill.rpt only) or `extraction_output\rpt_xml` (AprBill, AprInOut, AprPan, AprPartyWise).
So no field list can be given. Source: Approval print uses `AprBill` unless `MsAprImgPrint = Y`, then `AprBillImg`
(`TR_APR_ISU.cs:6742`, `:6766-6772`); CO_SET_NEW company 01 `APR_IMG_PRINT = N` → AprBill is what this lab prints.

### Q28: SAL-676 print heading / number prefix / UPI (print fails on this laptop → report file + BOOK_DATA)

Bill View/Print fails here (D4, Crystal 0x800A5023); answered from `SalesBillA4Gst.xml` (the only file in the 026 Print box, D4) and BOOK_DATA:
- Heading `{@RptTitle}` = `{BOOK_DATA.BOOK_NAME}` (L752, shown at Field3 L957) → **`Gold Tax Invoice`**.
- Number `{@RefNo}` (L747-751) = `BOOK_SR_NAME & "-" & VCH_NO`, plus `" / Ref No : " & BILL_NO` when a Ref No exists → 026 BOOK_SR_NAME
  **`T1`** → **`T1-00013 / Ref No : D7S32`** for my Q32 bill (or `T1-00013` without Ref). (346 Credit Note SR name `CR`, 035 `P1`.)
- **No UPI line on any Sales print file**: SalesBillA4Gst declares `SL_DATA.UPI_AMT` with **UseCount 0** (L195), SalesBillA4 the same; the other
  six SalesBill*.xml do not mention UPI. `Cash Amount :` prints `{@Cashamt}` = CASH_AMT (non-00045) (L677-680), so my bill would print Cash 5000,
  Card 3000, Gold Amount 9600, Bill Outstanding 16965 and the 2000 UPI nowhere.

### Q29: Mrp shown — BLOCKED (no throwaway company on Lite, M1; COL_MAST SALES `Mrp` = N), source answer

Sales column 30 `Mrp` (header `TR_SALE.cs:8939`) is hidden by COL_MAST, but every tag pick still loads `BAR_DETL.ITM_MRP` into it
(`TR_SALE.cs:12144`, `:12613`, reload `:14575`), and a non-zero Mrp prices the row (TotAmt = Mrp − line discount, NetAmt = TotAmt/(100+Tax%)×100
when the row has Tax%; ItRate/ItAmt/LbrRate/LbrAmt/OthAmt blanked) — see D5 Q16 (`TR_SALE.cs:11249`/`:11264`). Not measured.

### Q30: BarPrint10 label with 6 stones (locks 23:21 and 00:39-00:45)

1. Tag Opening 000/00008 row 5 ORG00022 with 6 stone lines SN (0.1-0.6 g, amount 0): Print Menu → View (BarPrint10 preview, works):
   ORG00022 label shows `G.5.000 / N.5.000` and **three** stone lines `SN / 0`, `SN / 0`, `SN / 0`; the other four tags show no stone lines
   ([`D7-q30-view3.png`](../evidence/desktop/D7-q30-view3.png)).
2. To see which three: Other > Only Tag Entry 015/00003, Itm Code ORG, tag **ORG00023** 5.000 g, 6 stone lines SN 1 pc, weights 0.1-0.6, Rate 100,
   W → ItAmt **10, 20, 30, 40, 50, 60** (BAR_IDTL ISR_NO 1-6, tag OthAmt 210, [`D7-g5.png`](../evidence/desktop/D7-g5.png)). Saved → Print Menu → View: label `ORG00023`,
   `G.5.000`, `N.5.000`, **`SN / 10`, `SN / 20`, `SN / 30`**, `DATACARE SOFTECH`, barcode, `GO` ([`D7-q30b.png`](../evidence/desktop/D7-q30b.png)).

**Answer: the first three stone lines in entry order (ISR 1-3) print; lines 4-6 are cut** (no fourth line, no "more" marker; the label
height does not grow). Same as the web's first-3 rule. Each line is `IT_CODE & " / " & totext(IT_AMT,0)` — stone code and **amount**, not weight
(`BarPrint10.xml` subreport `SubTagPrint.rpt` formula `{@OtherDetl}` L72, detail Section3 172 twips, no sort L68, link on CO_CODE/TAG_NO/VCH_SRNO
L98-101; subreport object Height 424 twips, CanGrow True, L415-421). The cut-off is the fixed label space (three 172-twip lines in the 424-twip box),
not a record limit.

### Data created (all D7, company 01, 2023-24)

| Item | State |
|---|---|
| Tag Opening 000/00008 (01/12/2023): ORG00018 5.5/0.5/5, ORG00019 10.5/0.5/10, ORG00020 6.5/0.5/6, ORG00021 3, ORG00022 5 + 6 stones | saved (Tag Opening deletes stop on NextImage → permanent) |
| Only Tag Entry 015/00003 (15/12/2023): ORG00023 5 g + 6 stones (10-60) | saved, kept, in stock |
| Sales 026/00013 (D7S32, ORG00018, 36565, card/UPI/cash, old gold) + URD 043/00004 (OG 2 g 80 % 9600) | saved, then **deleted** (Q34; DELETE_DATA rows) |
| Credit Note 346/00002 (ORG00018 back, 35500 + 1065) | saved, **kept** (points at the deleted bill; ORG00018 now in stock twice) |
| Purchase Return 048/00005 (D7Q35, C3 SURESH, ORG00019 out) | saved, kept |
| Sales Orders 020/00006, 00007, 00008 (D7O24A/B/C, 6000, adv 1000 each) | saved, kept |
| Order Cancel 081/00003 (00006, Adj 1500), 00004 (00007, 1000, ksar −100), 00005 (00008, 1000, ksar 1200) | saved, kept |
| Approval Isu 018/00005 (loose ORG 10 g), 018/00006 (ORG00021) | saved, kept (00005 closed by the 4 g return; 00006 closed by the sale) |
| Approval Rtn 019/00005 (loose ORG 4 g) | saved, kept |
| Sales 026/00013 (D7S36, Apr No 00006, ORG00021 as TAG `N`, 18540) | saved, kept (number reused after the Q34 delete) |
| Wh Sales 034/00005 (ORG00020 touch 92, 999 3 g received, 1 fine cut at 7200) | saved, kept |
All parties used: 000203 C1 RAMESH (customer), 000202 C3 SURESH (supplier). No master created. Dates 15/12/2023 except Tag Opening 01/12/2023.

### Lab incidents
- **Keystrokes into the coordinator's console (23:50)**: after closing Sales Return, the Claude console window took the foreground and my
  `{DOWN}{ENTER}` and `^a00013{ENTER}` went into it; `00013` was **queued as a message** in that console. I pulled it back with Up and deleted the
  5 characters with Backspace ([`D7-z2.png`](../evidence/desktop/D7-z2.png), [`D7-z3.png`](../evidence/desktop/D7-z3.png)) — nothing was sent. My helper now refuses to send keys/clicks unless DataCare (or its
  report preview) is the foreground window.
- Esc on the Wh Sales Ac Code field (help already closed) **closed the Wh Sales form without a prompt** (nothing saved).
- Gold URD Purchase opened from the sale writes a temporary PR_DATA header (NET_AMT 1, system date) before Save; Enter on its Vch No reloads it
  and clears the typed row.
- UPI panel: UpiType cannot be passed with Enter when UPI_DATA is empty (empty help loop); clicked the UpiAmt cell instead.
- Approval Rtn: an extra Enter after the help pick re-opened the help and gave `Duplicate Tag No` (cancelled, redone).
- NextImage .NET box on every Sales tag pick / bill load (Continue). Bill View not tried (known Crystal failure); label and approval report
  previews work.
- No ribbon Exit / Lite Soft; no settings, COL_MAST or books changed; desktop left on company 01 2023-24 main window, lock released.
