# Win(2) real-data replay R5, synthetic Lite Soft import (M1) and Year Create stop (D6) (22 Dec 2026)

Lab build `main` **374a9d30**. Lanes: R5 (real-data replay of the restored 2024-25 / 2025-26 desktop years against
the web, totals and counts only, after R4 in [WIN2-VERIFY-6](WIN2-VERIFY-6.md)), M1 (synthetic Lite Soft `.mdb`, G49)
and D6 (the Mac's year-change questions 11-13). Asked on issue #480.

## Summary

- **R5:** no Wh Sales voucher that matched in R4 stops matching; B253, B256 and B258 (R25) PASS. The cash/bank family
  drops from 289 to 100 clean vouchers only because #546 follows the source order of the day-book codes that the
  older desktop build saved the other way round (R5-01, oracle listing, B269). R5-02 (B270): 3 sale lines and 4 Wh
  lines where real R24 kept hidden tag values under SL_ROW_CHANGE N.
- **M1:** synthetic file and generator in [`../lab/litesoft-synthetic/`](../lab/litesoft-synthetic/). The web import
  (isolated tenant) matches the desktop's own Jet queries on every table. The desktop import is blocked on this Lite
  lab: no company other than 01, and BtnLite_Click rewrites HDD_MAST.REF_NO with no WHERE and exits. New U298, G211.
- **D6: Year Create not run (safety stop).** For company 01 it targets `SqlData\Next24.mdf`, which exists (same size
  as the real 2024-25 data), skips the create step (`MS_YEAR.cs:1320`) and would run about 95 `DELETE ... WHERE
  CO_YEAR <> '2024-2025'` on it (`:1403-1501`); the normal path also rewrites `Next23.BAK` / `NextMain.BAK`
  (`:1322-1332`). The owner chose to skip questions 11-13 (source only). Not to copy on the web: reusing an existing
  data file for the target year.

## New plan rows

- [ ] B269 | **Replay oracle: list the older-build cash day-book code order and purchase tax row 1 TOT_AMT as build differences** (R5-01): R24 ROJ_MEL_DATA has AC_CODE / LD_CODE swapped against the source on cash slots 01 / 04 (231 rows, 189 vouchers); the web follows `Ac_Rojmel.cs:181/:187` (#546 `cashBankLegs.ts:368-384`); 1 purchase stores tax row 1 TOT_AMT as TOT - HM where the web follows `Ac_Tax.cs:122` (#540). Data Refresh Apply on an older-build year would rewrite those codes. 
- [ ] B270 | **Sales / Wh Sales: real R24 (SL_ROW_CHANGE N) kept the tag's hidden Touch / West% on 3 sale lines and LType on 4 Wh lines that the web blanks** (R5-02, low): about 100 other lines were blanked as the web does (`saleLiteMrp.ts:78-91`; desktop `TR_SALE.cs:9214`, B265 rule :12720-12733); check on the desktop which tag-pick path under N skips the walk, or accept as data saved under Y. 
- [ ] U298 | **Data Import preview: an opening that is imported (account missing from the master) is listed under the heading "Not imported"** (M1-01): `app/(app)/utilities/data-import/page.tsx`; use a heading that matches each row. 
- [ ] G211 | **Data Import (docs): record three deliberate web differences** (M1-02): the over-width refusal before writing, the refusal of a file with no rows for this company (`dataImportLite.ts:507-525`), and Cancel doing nothing where the desktop still says "Process Are Complete...." and exits (`UT_IMPORT.cs:8443-8444`); add to `data-import.md` and `desktop-adaptations.md`. 

## Lane R5 (real-data replay)

## REALDATA-R5: real-year replay on main 374a9d30 (lane R5, 22 Dec 2026)

Aggregates only (counts, table/column names, book codes, LEDR_KEY slot codes, anonymous voucher indexes). No party names, phones,
addresses, item text or customer amounts. Lab build `C:\Users\DELL\wt\lab-build\web` at main **374a9d30** (#537, #538, #540, #542, #544,
##546, #548, #549, #551 and the docs PRs since bcf80d8f; also #509, #520 = B257/B259, #535/#544 = B265), untouched (`git status` 0 lines);
`apps/api/dist` built 22 Dec 19:43 after the 19:41 commit. Desktop copies R24 (2024-25) and R25 (2025-26) via `replay_ro` (password by
file, never printed). Outputs under `C:\Users\DELL\datacare-lab\realdata\out\` only. No local patch of the oracle was needed.

### Step 1: cluster 55497 for 374a9d30

- Same isolated PG16 cluster (`realdata\pg`, 127.0.0.1:55497, native binaries), `pg_ctl start -w`.
- `prisma migrate deploy` (URLs from `scripts\pgenv.sh`, never printed): **6 pending applied** (user_rights_per_company,
  contra_book_outward, rate_cut_isu_fix_west_prc, cash_day_book_party, purchase_tag_rate_type, seeded_book_series), 78 total, up to date.
- `node scripts\setup-pg.cjs roles` + `verify`: `{ ok: true, rls: true }`; system identifier 7721372530541208104 (unchanged).
- Replay unpatched: `scripts\run-replay.sh R24 2024-2025 out\r24-r5`, `scripts\run-replay.sh R25 2025-2026 out\r25-r5` (no `--book`).
- New aggregate helpers in `realdata\scripts\` (no values printed): `fam-same.mjs` (per family: cases whose difference list is
  identical R4 vs R5), `whvch.mjs` (per voucher, anonymous index W01.., differing table.column sets; index map kept in
  `out\r5-wh-index-r24.json` / `-r25.json`, which stay on the laptop), `cbshape.cjs` / `cbsrc.cjs` (cash day-book code side),
  `salefine.cjs` / `saletag.cjs` (sales tagged-line touch classes).

### Step 2: full R24 replay, 374a9d30 vs R4 (bcf80d8f)

685 vouchers, **678 replayed**, 214,352 fields compared (same), **3,087 differences** (R4 2,615). Refusals **7** (same 7). Context load
39,044 rows / 64 tables, 0 refused. Matched exactly **128/678** (R4 317). No build errors.

"Listed" / "other" / "clean excl. listed" as in R4, classified with the 374a9d30 oracle (`lib.mjs` incl. B259). The R4 run is also shown
re-classified with the 374a9d30 oracle ("R4*"), so the web change is separated from the oracle change.

| Family | Vouchers | Replayed | Refused | Matched exactly R4 -> R5 | Differences R4 -> R5 | Listed R5 | Other R4 (R4*) -> R5 | Clean excl. listed R4 (R4*) -> R5 | Cases with identical difference list |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| CASH/BANK | 289 | 289 | 0 | 241 -> **52** | 48 -> **510** | 48 | 0 (0) -> **462** | 289 (289) -> **100** | 100/289 |
| CONTRA | 37 | 37 | 0 | 36 -> 36 | 1 -> 1 | 0 | 1 (1) -> 1 | 36 (36) -> 36 | 37/37 |
| FINE JV | 14 | 14 | 0 | 14 -> 14 | 0 -> 0 | 0 | 0 -> 0 | 14 -> 14 | 14/14 |
| WH SALES | 15 | 15 | 0 | 2 -> 2 | 32 -> 32 | 28 | 4 (4) -> 4 | 11 (11) -> 11 | **15/15** |
| SALES ORDER | 42 | 42 | 0 | 7 -> 7 | 36 -> 36 | 36 | 0 -> 0 | 42 -> 42 | 42/42 |
| SALES | 189 | 188 | 1 | 0 -> 0 | 2,250 -> **2,259** | 2,226 | 78 (24) -> **33** | 131 (180) -> 180 | 182/188 |
| PURCHASE | 74 | 74 | 0 | 0 -> 0 | 240 -> **241** | 240 | 45 (0) -> **1** | 29 (51) -> **50** | 73/74 |
| RATE CUT | 25 | 19 | 6 | 17 -> 17 | 8 -> 8 | 8 | 0 -> 0 | 19 -> 19 | 19/19 |
| **Total** | **685** | **678** | **7** | 317 -> **128** | 2,615 -> **3,087** | **2,586** | 128 (29) -> **501** | 571 (642) -> **452** | 482/678 |

Row/table-level items unchanged from R4 (book 043 P3 rows, PURCHASE ROJ_MEL unpaired listed rows, PR_IDTL unpaired listed, SALES ORDER
MADJ). Missing-column set unchanged (105 R24).

#### What changed, by cause

| # | Family / table.column | Vouchers (fields) R4 -> R5 | Kind | Detail |
|---|---|--:|---|---|
| C1 | CASH/BANK ROJ_MEL_DATA.AC_CODE + LD_CODE | 0 -> 189 (462) | NEW, older-build data vs source (#546); oracle gap | Books 001 (CASH REC, slot 01: 56 rows) and 002 (CASH PAY, slot 04: 175 rows) = every cash voucher of the year; the two codes are exactly swapped (231/231 rows). Desktop R24 holds the party in LD_CODE; the web now holds it in AC_CODE. Bank books untouched. Finding R5-01. |
| C2 | SALES SL_DETL.ITM_TOUCH / ITM_WEST_PRC / ITM_FINE + MAIN_STOCK.ITM_TOUCH / ITM_FINE | 0 -> 3 (15) | NEW web (#509 Lite walk, kept by B265 for SL_ROW_CHANGE N) | Book 026, 3 single-line tagged vouchers (May, June, July 2024): desktop kept the tag's Touch and West% (hidden in R24 COL_MAST SALES) and its fine; web blanks both and works the fine out again from NetWt + GhtWt. Finding R5-02. |
| C3 | SALES SL_DETL.KR_NET_WT + MAIN_STOCK.KR_NWT | 6 -> 3 (12 -> 6) | FIXED (B257) | Both untagged lines with stone rows and 1 tagged line now match; left 3 tagged lines (R3 S7b, harness / data). |
| C4 | PURCHASE TAX_DATA.TOT_AMT | 0 -> 1 (1) | NEW, older-build data vs source (#540); oracle gap | Book 041, the only R24 purchase with tax rows and an other amount: desktop tax row SR 1 TOT_AMT = TOT - HM (same as row 2); web row 1 = TOT - (OTH + OTH_TAX + HM + HM_TAX), the source's row 1 (difference = the purchase's OTH_AMT). Finding R5-01. |
| C5 | PURCHASE TEMP_BOOK_DATA.BOOK_NAME 23, ROJ_MEL_DATA.LEDR_KEY 22; SALES BOOK_NAME 54 | now listed | ORACLE FIXED (B259) | `REPORT.md` / `cols.mjs` build differences: BOOK_NAME SALES 79, PURCHASE 23; PURCHASE ROJ_MEL_DATA.LEDR_KEY 22, exactly the R4-01 "how to verify" numbers. |
| C6 | WH SALES (R24) | identical | no change | 15/15 vouchers have a byte-identical difference list (same rows, columns, values) R4 vs R5. |

The other R24 residue is unchanged from R4: SALES VCH_SRNO 3+3, KR_FINE 1+1, KR_NAME 1 (R3 S8), TAG_GWT/TAG_NWT 1+1 (S4), TOT_AMT 1 (S10);
CONTRA CRDR_TYPE 1 (C1); WH SALES RATE_CUT_ISU.LBR_TYPE 4 (see B258). Grouped list: `out\r24-r5-groups.md`.

#### R25 full replay (3 vouchers)

3 vouchers, 3 replayed, **1,335** fields (R4 1,334: RATE_CUT_ISU.FIX_WEST_PRC now exists on the web and matches), **6 differences** (R4 7),
0 refused, 0 matched exactly (same).
- PURCHASE 1: unchanged (MAIN_STOCK TBL_CODE 1, ITM_DISC text 1); identical difference list.
- WH SALES 2: **RATE_CUT_ISU.LBR_TYPE 1 -> 0** (B258/B265: R25 CO_SET.SL_ROW_CHANGE = 'Y', tag line keeps its LType). Left: MAIN_STOCK.ITM_DISC
  text form 2, listed TBL_CODE 1 / ITM_SIZE 1. Missing columns 21 -> 20 (RE_TRFR, ITM_STYLE left).

### Step 3: the Mac's questions

#### 3.1 Wh Sales vouchers that matched in R4 and no longer match

**None.** R24: 15 vouchers, matched exactly R4 {W13, W14} -> R5 {W13, W14}; all 15 have an identical difference list in R4 and R5
(`fam-same.mjs`, `whvch.mjs`). Clean excl. listed 11/15 both runs (W-indexes with the 4 LBR_TYPE lines unchanged). R25: 2 vouchers, neither
matched in R4; one improved (LBR_TYPE fixed), the other identical. RATE CUT (same wholesale code path): 19/19 identical, 17 exactly matched
both runs. The #544 Wh Sales changes (silver legs 07/14, hidden GhtWt fine, printed balances, rate from a typed amount) are not reached
by any differing field of the real years: no silver leg, no AC_DATA / ROJ_MEL_DATA / RATE_CUT_ISU amount or fine difference in any Wh
Sales or Rate Cut voucher. As-stored Account (B245): wholesale R24 37 match / 3 differs (the same type-13 rows), R25 2/2 match; stock
check wholesale R24 0/15/0 minor only (same columns), R25 2/0/0. Index map: `out\r5-wh-index-r24.json` (laptop only).

#### 3.2 B253 (sales KR_NET_WT default) — **PASS**

SL_DETL.KR_NET_WT differing lines 6 -> **3**, MAIN_STOCK.KR_NWT 6 -> 3. `krnet.cjs`: the 2 untagged lines with stone rows (R4-02 / B257) and
one tagged line now match; every untagged line of the year matches. The 3 left are tagged lines where the desktop value is neither the line's
gross nor the tag value the harness sends (R3 S7b: data typed differently from the tag, harness-only, `replay/lib.mjs` sends the tag's
KR_NET_WT). No web-default line differs.

#### 3.3 B256 (oracle build-difference rows + G59) — **PASS**

R4 left two B256 items (moved to B259): BOOK_NAME of books renamed with OLD twice, and paired purchase day-book renumbering. Both now
listed: TEMP_BOOK_DATA.BOOK_NAME SALES 79 (54 of book 026 + 25 of 027) and PURCHASE 23 (book 043); PURCHASE ROJ_MEL_DATA.LEDR_KEY 22
vouchers. PURCHASE "other" 45 -> 1 (the 1 is the new C4); SALES other 78 -> 33 (24 old residue + the new C2). The rest of B256 (ITM_LOT,
RATE_WITH, TAG_GWT/NWT, OTH_AMT, TBL_CODE, type-13, PR_IDTL.AC_CODE) still listed with the same counts. G59 command not re-run (PASS in R4,
`git diff bcf80d8f..374a9d30 -- web/apps/api/integration/` touches only `replay/lib.mjs`, +19/-4, the B259 listing).

#### 3.4 B258 — **PASS for the plan row (R25); 4 R24 lines recorded in R5-02**

Plan row B258 = "Wh Sales: hidden LType blanked after a tag pick; desktop keeps the tag's LBR_TYPE" (R4-03), refined by B265 (keep only with
SL_ROW_CHANGE 'Y'). R25 (SL_ROW_CHANGE Y, newest build): RATE_CUT_ISU.LBR_TYPE **1 -> 0** differences. R24 (R24 copy's CO_SET.SL_ROW_CHANGE
'N' for company 01): 4 lines still 'N' (desktop) -> '' (web), as B265 decided for N; the same N-company pattern as the new sales lines in
R5-02 (the desktop kept hidden tag cells on a few lines under N), so they are recorded there.

If "B258" in #480 means "one wholesale voucher short in 2025-26": no wholesale voucher is short. R25 desktop RATE_CUT_DATA book 034 (WH
SALES) 2 vouchers, 2 replayed, 2 in the as-stored Account check (2 match), 2 in the stock check (2 match); R24 book 034 15/15, book 064
(RATE CUT) 25 with the same 6 refusals as R4.

### Step 4: re-checks

#### As-stored account check per family (`scripts\runacct.sh R24 2024-2025 r24-asstored5`, `R25 2025-2026 r25-asstored5`)

| Family | total | match R4 -> R5 | differs R4 -> R5 | unverified | note |
|---|--:|--:|--:|--:|---|
| cash-bank | 289 | 289 -> **100** | 0 -> **189** | 0 | changed columns ROJ_MEL_DATA.AC_CODE 231, LD_CODE 231 (C1): Data Refresh Account would now rewrite the day book of every older-build cash voucher. R5-01. |
| contra / fine-jv / party opening | 37 / 14 / 108 | all | 0 | 0 | same |
| sales-order | 42 | 38 | 0 | 4 | same |
| wholesale | 40 [R25 2] | 37 [2] | 3 [0] | 0 | same (type-13 rows) |
| sales | 189 | 0 | 189 | 0 | same (older-build leg numbering) |
| purchase | 51 [R25 1] | 0 [1] | 0 | 51 [0] | same (R4-04) |
| sales-return / order-cancel | 1 / 1 | 0 | 0 | 1 / 1 | same |

#### G47 stock check per area: identical to R4 in both years (R24 sales 0/0/189, wholesale 0/15/0, sales-order 34/3/0, purchase 1/50/0,
tag-opening 0/0/93, item-opening 0/3/0; R25 wholesale 2/0/0, purchase 1/0/0, tag-opening 3/0/0). No `differs` on wholesale / purchase /
sales-order.

#### B29 ledger / day-book shape: identical to R4 except CASH/BANK ROJ_MEL_DATA "all fields match" 289 -> 100 (C1; rows 518 / 518, 0 unpaired).

#### B241 / B242 / B245: hold (no Wh Sales / Rate Cut amount difference; Rate Cut ROJ_MEL AC_NAME 0; wholesale MAIN_USER / AC_NAME 0).

### Findings

#### R5-01 [B] Replay oracle — two source-order changes of #546 / #540 show as defects on older-build real data
- Severity: low (harness only for the replay; note for Data Refresh). 190 vouchers / 463 fields.
- Scenario (exact, repeatable): `scripts\run-replay.sh R24 2024-2025 out\r24-r5` on 374a9d30; `node scripts\cols.mjs out\r24-r5 CASH/BANK`,
  `node scripts\cbshape.cjs out\r24-r5`, `node scripts\cbsrc.cjs out\r24-r5`, `node scripts\cols.mjs out\r24-r5 PURCHASE`.
- Desktop (expected): (a) Cash_Rojmel writes the cash-movement row (slot 01 receipt, 04 payment) as `A.AC_CODE, B.AC_CODE` = party in
  AC_CODE, cash account in LD_CODE (`unified/src/csharp/DataCareNext/Ac_Rojmel.cs:181`, `:187`; NextDm same lines; called from
  TR_CASH.cs:3089). The R24 data (older build, "Next24M") holds them the other way round on **231/231** rows (books 001 slot 01: 56,
  002 slot 04: 175); slots 02/03/05/06 and all bank books agree with the source. The lab NextDm desktop (Next23, mock data) shows both
  shapes: cash receipt vouchers 00001-00002 party in LD_CODE, 00003 onward in AC_CODE. (b) Purc_GST tax row SR 1 TOT_AMT =
  `A.TOT_AMT-(A.OTH_AMT+A.OTH_TAX_AMT+A.HM_AMT+A.HM_TAX_AMT)` (Ac_Tax.cs:122; rows 2/3 `A.TOT_AMT-(A.HM_AMT+A.HM_TAX_AMT)` :124, :126).
  R24's only purchase with an other amount and tax rows (book 041) stores row 1 = TOT - HM (like row 2).
- Web (actual): (a) `apps/api/src/modules/finance/cashBankLegs.ts:368-384` CASH_ROWS (`ac: 'party', ld: 'settle'`), #546, which itself
  notes the older build holds them reversed; migration `20261222130000_cash_day_book_party` swaps stored web rows. (b)
  `apps/api/src/modules/purchase/purchasePosting.ts:666-670` (row 1 TOT_AMT = bill - OTH - OTH_TAX), #540. Both follow the source; the oracle
  (`integration/replay/lib.mjs` `fieldBuildDifferenceOf`) lists neither, so 189 cash vouchers (462 fields) and 1 purchase (1 field) count as
  defects; CASH/BANK clean excl. listed 289 -> 100, exactly-matched 241 -> 52.
- Data Refresh note: `runacct.sh` R24 cash-bank 289 match -> 100 match / **189 differs** (ROJ_MEL_DATA.AC_CODE / LD_CODE 231 each). Data Refresh
  Apply on an older-build year would rewrite those day-book codes into the source order, which the desktop's own refresh (Cash_Rojmel) would
  also do; no amount, name or report column changes ("no Lite report reads the codes of this row", cashBankLegs.ts:371).
- Evidence: aggregate counts above; no screenshots (replay lane).
- Edition check: Cash_Rojmel and Purc_GST are common to Lite and Pro (no MsSoftType branch; Purc_GST's UAE branch not taken).
- Needed: in the oracle, list as desktop build differences (a) CASH/BANK ROJ_MEL_DATA AC_CODE/LD_CODE when the pair is exactly swapped on
  slot 01 of a CASH REC book or slot 04 of a CASH PAY book; (b) PURCHASE TAX_DATA.TOT_AMT on SR_NO 1 when desktop - web = PR_DATA.OTH_AMT +
  OTH_TAX_AMT. Why: the real-year report would read CASH/BANK 289/289 and PURCHASE 51/51 non-043 clean again, so real defects stand out.
- Fix hint: `web/apps/api/integration/replay/lib.mjs` `fieldBuildDifferenceOf` (+ `test/replayBuildDifferences.test.ts`).
- How to verify the fix: rerun R24; `split.mjs`: CASH/BANK other 0, cleanExclBuild 289; PURCHASE other 0.
- Plan check: B255 / B259 (same kind of oracle listing for purchase renumbering) — related, these two columns are not covered.
- Proposed plan row: **"Replay oracle: list the older-build cash day-book code order (ROJ_MEL_DATA AC_CODE/LD_CODE swapped on cash slots 01/04,
  Ac_Rojmel.cs:181/:187, #546) and purchase tax row 1 TOT_AMT with the other amount (Ac_Tax.cs:122, #540) as build differences (real data R5:
  189 cash vouchers / 231 rows, 1 purchase)."** Size S, WP-D2.

#### R5-02 [B] Sales (and Wh Sales) — under SL_ROW_CHANGE N the web blanks hidden tag cells that the real desktop kept on a few lines
- Severity: low (3 sale lines: touch, west %, fine weight in SL_DETL and MAIN_STOCK; no money; plus 4 Wh lines LBR_TYPE text, no money)
- Scenario (exact, repeatable): R24 full replay; `node scripts\cols.mjs out\r24-r5 SALES`, `node scripts\salefine.cjs out\r24-r5`,
  `node scripts\saletag.cjs out\r24-r5`; read-only R24 counts SL_DETL x BAR_DETL by month (q.cjs).
- Desktop (expected): R24 company 01 has CO_SET.SL_ROW_CHANGE 'N' and COL_MAST SALES hides Touch, West%, Fine (and BagWt, Ght%, Lbr%,
  LDisc%, Mrp, RtWith ...). `MSG_EnterCell` blanks a zero-width cell the Enter walk crosses (`unified/src/csharp/DataCareNext/TR_SALE.cs:9214`,
  NextDm :9143-9173); B265: only a last-row tag under 'Y' skips the walk (TR_SALE.cs:12720-12733). Real R24 data: of the tagged sale lines
  whose tag has a non-zero touch, ~100 store touch 0 (walked and blanked, as the web does) but **3** (book 026, single-line vouchers,
  May / June / July 2024) store the tag's Touch and West% and a fine worked from them. Wh Sales: 4 of 20 tagged issue lines (June 2024,
  March 2025) store LBR_TYPE 'N' with LType hidden (R4-03). Why the desktop skipped the walk on those lines cannot be read from the stored
  data (the setting may have been 'Y' at the time; R25 has 'Y').
- Web (actual): `apps/api/src/modules/sales/saleLiteMrp.ts:78-91` `walkLiteHiddenLine` (core `packages/core/src/saleLiteMrp.ts:151-163`
  `saleLiteWalkedBlanks`) blanks Touch / West% on every non-import line of an N company and re-derives the fine (NetWt + GhtWt), from #509
  (after R4); Wh Sales `wholesaleHiddenCells.ts` blanks LType (B248). On bcf80d8f the 3 sale lines matched.
- Evidence: SL_DETL ITM_TOUCH / ITM_WEST_PRC / ITM_FINE 3, MAIN_STOCK ITM_TOUCH / ITM_FINE 3 (desktop non-zero, web 0); all other 241 tagged
  lines desktop 0 / web 0.
- Edition check: the Lite column setup (COL_MAST) and the tag-pick walk are common to Lite and Pro; this company runs Lite-hidden columns.
- Needed: a desktop check (D-lane) of whether, with SL_ROW_CHANGE N, any tag-pick path (F-key help vs typed tag, a pick on an earlier row,
  editing a saved bill) leaves the hidden Touch / West% / LType of the tag; if one does, the web must keep the tag's values on that path.
  If none does, nothing to change (the 3 + 4 lines are an earlier setting state). Why: fine weight in the stock and fine reports of those lines.
- Fix hint: `saleLiteMrp.ts walkLiteHiddenLine`, `wholesaleHiddenCells.ts` (only if the desktop check finds such a path).
- How to verify the fix: R24 replay SALES SL_DETL ITM_TOUCH / ITM_WEST_PRC / ITM_FINE 0 differences; WH SALES RATE_CUT_ISU.LBR_TYPE 0.
- Plan check: B157 / B265 / B258 — related; they decided the N walk from the lab desktop (D2 / D3), this is the real-data counter-sample.
- Proposed plan row: **"Sales / Wh Sales: real R24 (SL_ROW_CHANGE N) kept the tag's hidden Touch / West% on 3 sale lines and LType on 4 Wh
  lines that the web blanks (#509, B248); check on the desktop which tag-pick path under N skips the walk."** Size S, low, WP-T3 / WP-T4.

### Coverage
- R24 full replay: done (685 / 678 / 3,087 / 7 refused). R25 full replay: done (3 / 3 / 6 / 0).
- Wh Sales regression list: none (R24 15/15 identical, R25 1 improved, 1 identical; Rate Cut 19/19 identical).
- B253 PASS, B256 PASS (B259 verified), B258 PASS on R25 (R24 4 lines under N -> R5-02); B257 PASS, B259 PASS.
- B29, B241, B242, B245, G47 hold; as-stored cash-bank changed (R5-01).
- New since R4: R5-01 (cash day-book code order 189 vouchers, purchase tax row 1 TOT_AMT 1 voucher; web follows the source, oracle gap),
  R5-02 (3 sale lines touch / fine, from #509).
- Not re-run: G59 (`--book` run), not asked; not exercisable: purchase hallmark legs 16/17, silver fine leg 30, Wh silver legs 07/14
  (no such voucher in R24 / R25).

### Wrap-up
Cluster 55497 stopped (`pg_ctl stop -m fast`; status: no server running). Lab build untouched (`git status` 0 lines). No browser run, no
desktop GUI. Read-only SQL only on R24 / R25 (replay_ro) and Next23 (one aggregate query on cash day-book code side). Nothing written to
55470, the desktop, `C:\DataCareNextS\SqlData\` or any repo. Outputs: `realdata\out\r24-r5`, `r25-r5`, `r24-asstored5`, `r25-asstored5`,
`out\r24-r5-groups.md`, `out\r5-wh-index-r24.json`, `out\r5-wh-index-r25.json`; logs `realdata\out-r24-r5.log`, `out-r25-r5.log`,
`out-r24-asstored5.log`, `out-r25-asstored5.log`, `r24-asstored5-*`, `r25-asstored5-*`.

## Lane M1 (synthetic Lite Soft import)

## M1 — G49 synthetic Lite Soft .mdb import: desktop vs web (Win(2), 22 Dec 2026)

### Safety gate — desktop: BLOCKED (nothing run on the desktop)

Read before any action (NextDm source `unified/src/csharp_nextdm/DataCareNext/`, authority `unified/src/csharp/DataCareNext/` has the same lines):

1. **A throwaway company cannot be created on this Lite desktop.** `MS_COMPANY.cs:5911-5915` (authority `:6056`):
   `if MsSoftType = "L" and tCoCode <> "01" -> MsgBox "You Cant Creat New Company For DataCare Next Lite Version"; return`.
   `MsSoftType` is read from `Next23.HDD_MAST.REF_NO` (`MS_OPNCOMP.cs:645-660`); it is `L` (one row, one column, read now).
   The only way round is to change `HDD_MAST.REF_NO` (the lab's edition setting, shared by company 01) — not approved.
2. **Company save touches company 01 and starts Year Create** even in Pro: `MS_COMPANY.cs:6042` (authority `:6192`)
   `UPDATE LOCT_MAST SET TRY_DATE = now+10 WHERE CO_CODE = '01' AND LC_CODE = '00'` (hard-coded company 01), then for a
   new company `:6045-6059` opens `MS_YEAR` (Year Create — forbidden; known to reuse `C:\DataCareNextS\SqlData\Next24.mdf`/
   `Next25.mdf`). The year database is per year, shared by all companies (`MS_OPNCOMP.cs:572-599`, `SqlData = "Next"+yy`):
   a 2023-24 throwaway company would live inside the lab database `Next23`.
3. **The Lite Soft import itself writes outside the target company** (`UT_IMPORT.cs` BtnLite_Click `:8413-8445`, authority same lines):
   - `:8434` `UPDATE HDD_MAST SET REF_NO = 'S'` — no WHERE, whole `Next23`: switches the lab desktop edition L -> S for company 01 too.
   - `:8437` `UPDATE LOCT_MAST SET TRY_DATE = now+10 WHERE CO_CODE = '01' AND LC_CODE = '00'` — company 01's row.
   - `:8435-8436` `YEAR_MAST.OP_DATE = today` for the current company in NextMain and Next23.
   - `:8443-8444` `MsgBox "Process Are Complete...."` then `Application.Exit()` — closes the shared desktop; lanes may not relaunch it (LAB.md 5a).
   - The five steps delete the current company's data before inserting: `Lite_AcMast :8696` `DELETE AC_MAST WHERE CO_CODE=cur AND AC_CODE>='00101'`,
     `:8779` `UPDATE CO_SET SET VB_IMPORT='Y'`, `:8770-8772` `DELETE/INSERT AC_MAST_SRNO` (NextMain); `Wh_Item :4248/4261/4286/4296`
     `DELETE PRODUCT_MAST/GROUP_MAST/TABLE_MAST/ITEM_MAST WHERE CO_CODE=cur`; `WH_AcOpbl :4332/4365` `DELETE OP_DATA`, `DELETE AC_MAST >= '00101'`;
     `Lite_BarData :8459-8461` and `WH_ItOpbl :3889/3975-3977` `DELETE ITM_OPBL/BAR_DATA/BAR_DETL/BAR_IDTL WHERE CO_CODE=cur`.
     Run while logged into company 01 this would wipe company 01's masters, tags and openings.
   - No CREATE/ATTACH/BACKUP/RESTORE/file operation in BtnLite_Click or its steps (only the .mdb is opened, `TrfrConn :3193`).

Databases attached now (`sys.master_files`): Next23, NextMain, Next21 (all in MSSQL DATA), R24/R25 (`datacare-lab\realdata`).
Files in `C:\DataCareNextS\SqlData\`: Next23.BAK, Next23_log.ldf, Next24.BAK/.mdf/.ldf, Next25.mdf/.ldf, NextImage.mdf/.ldf/.rar, NextMain.BAK, DataCareNext.exe. None touched.

**Conclusion:** step 2 of G49 (desktop import into a throwaway company) cannot be done within the approval: (1) blocks the
company, (2) and (3) write company 01 rows and the shared edition flag and close the program. Not run. The desktop was not acquired.

Second desktop blocker (process): the import ends in `Application.Exit()` (`UT_IMPORT.cs:8444`, also after "No"), and
LAB.md 5a forbids lanes to relaunch the desktop, so "leave the desktop logged into company 01" could not hold either.

### What was created (nothing on the desktop, nothing in tenant `default`)

- **Synthetic file**: `C:\Users\DELL\datacare-lab\mdb\litesoft-synthetic.mdb` (Jet 4 format, ACE 12 via ADOX, invented
  data, year 2026-2027) and `litesoft-synthetic-overlong.mdb` (same + account 00114 with a 60-char address).
  Generator: `mdb\make_litesoft_synthetic.py` (lab venv, pywin32; `--year`, `--out`, `--overlong`). A PowerShell
  generator was blocked on write by the antivirus (content-based), so the generator is Python.
  Content: company 01 + second company 02; 13 parties 00101-00113 (+ installer 00001 CASH, ignored as master), a
  quote in ADD1/ADD3 (00102), NULL mobile (00103), empty mobile (00104), at-width texts (00105: 50-char name/address,
  15-char mobile, 16-char phone, 12-char PAN, 28-char area); openings Cr / Dr / zero / gold-only / silver-only /
  multi-row / money+fine netting to zero / dated after the year / account missing from the master / installer cash;
  3 products, 3 groups, 1 counter, 6 items (gold/silver tagged and loose, diamond, CZ pcs-rated); loose stock with
  +/- rows, a nets-to-zero item, previous-year and after-year rows; 4 tags in the year (one tag with two BAR_DETL rows),
  1 tag in the previous year, 4 stones (one with a TAG_NWT that differs from the tag's net weight).
- **Desktop-side expected values**: the desktop's own Access SQL from the five steps was run read-only on the file with
  `Microsoft.Jet.OLEDB.4.0` (32-bit, the provider `TrfrConn :3199` uses), queries in `mdb\desk_queries.txt`; the C#
  post-processing (quote blanking, Mid() truncation, HAVING/abs filters, numbering) was applied by hand from the source.
  This proves the file opens with the desktop's provider; it is not a desktop run.
- **Web test tenant**: `m1lab` in a separate Postgres cluster (`datacare-lab\lanes\M1\pg`, 127.0.0.1:55481, migrations
  + rls.sql + setup_roles.sql), its own API (lab-build dist, port 4010, `APP_TENANT_ID=DEMO_TENANT=m1lab`) and web
  (lab-build build copied to an ignored `.next-m1` with the API origin set to 4010, port 4011). Secrets in
  `secrets\m1-lab.env` (not printed). The lab DB 55470 / tenant `default` was never connected to. All stopped after the
  run; `.next-m1` removed; `git status` of the lab-build worktree is clean. Restart: `pg_ctl -D lanes\M1\pg start -o "-p 55481 ..."`.
- **Web run** (Playwright, 1366x768, operator path: login admin / Ctrl+O / Data Import / Lite Soft / choose file /
  Import / OK): evidence `evidence\M1\M1-import-main-open-web.png`, [`M1-import-main-preview-web.png`](../evidence/M1/M1-import-main-preview-web.png),
  [`M1-import-main-after-web.png`](../evidence/M1/M1-import-main-after-web.png), [`M1-import-overlong-preview-web.png`](../evidence/M1/M1-import-overlong-preview-web.png) (+ `.txt` dumps). Dialogs seen:
  `confirm: Are You Sure To Import Old Software Data In Next Software ?`, `alert: Process Are Complete....`, then signed out.

### Comparison per table (desktop = source-derived on the same file; web = rows read from tenant m1lab)

| Table | Desktop (source) | Web | Match |
|---|---|---|---|
| AC_MAST (> '00100', co 01) | 13 | 13 | yes |
| AC_MAST_SRNO | 1 = last row read (00113) | 1 (00113) | yes |
| PRODUCT / GROUP / TABLE / ITEM_MAST | 2 / 3 / 1 / 6 | 2 / 3 / 1 / 6 | yes (SALE_AC/PURC_AC 0000x mapped to named codes: recorded) |
| OP_DATA rows | 7 (00001, 00106, 00107, 00109, 00110, 00113, 00150) | 7 (00001 written as `CASH`: recorded) | yes |
| OP_DATA money | Cr 13,250.40 (12,500.50 + 749.90); Dr 13,700.25 (5,000 + 8,400.25 + 300; 00109/00110 0 'D') | same | yes |
| OP_DATA gold fine | 16.595 C (12.345 + 4.250) | same | yes |
| OP_DATA silver fine | 100.000 C (00113), 250.500 D (00110) | same | yes |
| Zero / netting-to-zero / after-year openings | 00108, 00111, 00112 not written | not written | yes |
| ITM_OPBL | 3: M1CZ 100 pcs amt 1,500; M1GC 1 pcs 15.700 g / 15.250 n fine 13.969; M1SL 749.250 fine 524.475 | same values, VCH_NO = item type, SR_NO 1-3 | yes |
| BAR_DATA | 2 (00001 gold, 00002 silver) | 2 | yes |
| BAR_DETL | 5 (M1T004 twice, from its two grouped detail rows) | 5 (M1T004 twice, SR 3 and 4) | yes |
| BAR_DETL fine | gold 7.441 + 4.580 + 2.748 x 2 = 17.517; silver 46.250 | same | yes |
| BAR_IDTL (stones) | 3 (M1T001 x2, M1T003 x1; M1T002 stone dropped, TAG_NWT 4.9 <> 5.0) | 3, same | yes |
| Stone pcs / amounts | 33 pcs; IT_AMT 7,200; PR(KR) 6,300 | same | yes |
| Previous-year tag / stock, second company 02 | not imported | 0 rows for 02 in every table; M1T099 not imported | yes |
| Quote in address (00102) | ADD1 and ADD3 blanked (`:8718-8752`) | kept as typed | differs, **recorded** (dataImportLite.ts:33, data-import.md) |
| NULL / empty mobile | '' / '' | '' / '' | yes |
| Long texts (Mid) | mobile 11, phone 11, PAN 10, area 25, design 15 | '+91 98250 1', '079-2656-12', 'ABCDE1234F', 25 chars, 'M1 DESIGN LONG ' | yes |
| Over-width text (overlong file) | SQL Server truncation error, unhandled (`DC_Main.cs:1220-1226`), program stops half-way, earlier steps kept | refused before writing: "AC_ADD1 "…" is longer than 50 characters.", Import disabled | differs (web safer), see M1-02 |
| YEAR_MAST.OP_DATE | today for **every** year of the company (`:8435-8436`, no year filter) | today for 2026-2027 **and** 2024-2025 | yes (desktop quirk reproduced) |
| AC_DATA / MAIN_STOCK legs | built later by refresh, dated MOp_dt-1 (new op date) / tag VCH_DATE | posted in the import: AC_DATA 9 (dated 21/12/2026), MAIN_STOCK 8 | recorded (data-import.md "Refresh posts…") |
| HDD_MAST / LOCT_MAST.TRY_DATE | written | not written | recorded (D-IMP-4) |

Desktop quirks the web reproduces faithfully (owner awareness, not findings): one tag with two BAR_DETL rows becomes two
BAR_DETL rows and two MAIN_STOCK rows (2 pcs in stock for one tag); a party whose money and fine net to zero in the
HAVING sum (00111: Cr 500 money, Dr 500 g gold) gets no opening at all; every year's OP_DATE is set to today, so the
older year 2024-2025 ends with OP_DATE 22/12/2026 > CL_DATE 31/03/2025.

### Findings

#### M1-01 [U] Data Import — "Not imported" panel lists an opening that is imported
- Severity: low
- Scenario: web tenant m1lab, company 01, 2026-2027; Ctrl+O, Data Import, Lite Soft, choose `litesoft-synthetic.mdb`
  (AC_DATA has an opening Dr 300 for account 00150, which is not in the file's AC_MAST).
- Desktop (expected): no preview; `WH_AcOpbl` (`UT_IMPORT.cs:4330-4363`) writes the OP_DATA row for 00150 without comment.
- Web (actual): the preview shows a panel headed **"Not imported"** whose only row reads "Account 00150 has an opening
  but is not in the file's account master; the opening is imported as the desktop does." After Import, OP_DATA has
  00150 Dr 300. Heading: `web/apps/web/app/(app)/utilities/data-import/page.tsx` (warnings panel, `<strong>Not imported</strong>`
  above `IssueTable caption="Import warnings"`); text: `web/apps/api/src/modules/utilities/dataImportLite.ts` (WH_AcOpbl warning).
- Evidence: [`M1-import-main-preview-web.png`](../evidence/M1/M1-import-main-preview-web.png); tenant m1lab `SELECT "AC_CODE","OP_AMT","OP_SIGN" FROM "OP_DATA"` -> 00150 300 D.
- Edition check: Lite Soft is the only importer (D7).
- Needed: the panel heading must not say an imported row is not imported: e.g. heading "Notes" (or split warnings into
  "Not imported" for the skipped/installer rows and "Imported with a note" for this one). Why: an operator reading
  "Not imported" re-enters the 300 opening by hand and doubles the party's balance.
- Fix hint: page.tsx warnings panel; optionally a `kind` field on the warning in dataImportLite.ts.
- How to verify: import the same file; the 00150 row appears under a heading that says it was imported; OP_DATA has it once.
- Plan check: G49, U144, U276, B156 do not cover the preview wording.
- Proposed plan row: `U-new | Data Import preview heads every warning "Not imported", including the opening of an account missing from the master that IS imported (00150 in the G49 synthetic file); use a heading that matches each row (M1-01)`.

#### M1-02 [G] Data Import — two web refusals are not in the deliberate-differences list
- Severity: low (documentation)
- Scenario: (a) `litesoft-synthetic-overlong.mdb` (00114 AC_ADD1 60 chars; AC_MAST.AC_ADD1 is varchar(50) on both
  apps); (b) source of a file with no rows for the session company.
- Desktop (expected): (a) the string-built INSERT fails with a SQL Server truncation error that nothing catches
  (`DC_Main.cs:1220-1226` OpenRecordSetDc has no try), the program stops after the earlier steps have already deleted
  and rewritten data (no transaction); (b) the five steps delete the company's masters and import nothing.
- Web (actual): (a) preview lists "AC_ADD1 "OVERLONG ADDRESS …" is longer than 50 characters." under "Rows that cannot
  be imported" and the Import button stays disabled ([`M1-import-overlong-preview-web.png`](../evidence/M1/M1-import-overlong-preview-web.png)); (b) `companyMismatch`
  (`dataImportLite.ts:507-525`) refuses "The file has no rows for company 01 …".
- Edition check: Lite Soft only.
- Needed: add both to `docs/handbook/web/data-import.md` "Deliberate differences" (and desktop-adaptations.md), so the
  next comparison does not re-report them; behaviour itself is right (safer than the desktop). Same for the first-question
  "No" path: the desktop still says "Process Are Complete...." and exits after No (`UT_IMPORT.cs:8443-8444` are outside
  the `if`), the web's Cancel does nothing.
- How to verify: the handbook table lists over-width refusal, other-company refusal and the No path.
- Plan check: not covered by G49 / D-IMP-2..4 text as read.
- Proposed plan row: `G-new (docs) | Data Import: record the web's over-width row refusal, the no-rows-for-this-company refusal and the Cancel-does-nothing path as deliberate differences in data-import.md / desktop-adaptations.md (M1-02)`.

#### M1-03 [G] G49 status — synthetic run done, desktop run impossible in the lab
- Severity: medium (process)
- What: the web importer read an Access file made by ACE (mdb-reader) and wrote every table exactly as the desktop source
  computes it from the same file (table above). The desktop side could not be run: Lite desktop cannot create a second
  company (`MS_COMPANY.cs:5911-5915`), and the import writes company-01 / edition rows and exits the program.
- Proposed plan-row text for G49: `G49: synthetic Lite Soft .mdb (lab mdb\litesoft-synthetic.mdb + generator) imported on the web into an isolated tenant: all 13 tables match the desktop's Access SQL run on the same file with Jet 4.0 (counts, money, gold/silver fine, stones, text truncation, second company, year filter) (Win(2) M1, 22 Dec). Open: a desktop run needs a disposable desktop install (Pro edition or a copy of Next23/NextMain on another SQL instance), because BtnLite_Click writes HDD_MAST.REF_NO (no WHERE), LOCT_MAST company 01 and exits; and a real owner .mdb (K02).`

### Coverage
- Gate (source): MS_COMPANY save, MS_YEAR hand-off, BtnLite_Click and the five steps read; databases and SqlData files
  listed: BLOCKED for the desktop as above. Desktop not acquired, not touched; window still
  `01 - DATACARE SOFTECH - 2023-2024 - ABC - L`, main window.
- Desktop values: source-derived (Jet run of the desktop's queries + C# rules by hand); no desktop screenshots exist, so
  M1-01/M1-02 have web screenshots + source only.
- Web: preview of both files and import of the main file through the screen; rows read with the owner role on the
  isolated cluster only. Pass on every table in the comparison.
- Not tested: AC_NAME/IT_NAME with a quote (the desktop's string-built INSERT would fail on it, so not a valid desktop
  input), Pro/other import buttons, dates with a time part, more than one location.

## Lane D6 (Year Create stop)

## D6: desktop year change (#480 questions 11-13) — BLOCKED before Year Create

BLOCKED (22 Dec 2026, before any desktop action): Year Create on company 01 (2023-24 → 2024-25) would **not** create a new
database. It would point the new year at the existing file `C:\DataCareNextS\SqlData\Next24.mdf`, which has the same size
as the real-data copy `R24.mdf` (38,076,416 / 16,973,824 bytes) and is very likely the original real-data file that R24 was
copied from. The rules for this lane say to stop in that case. Nothing was run: no desktop lock was taken, no screen was
opened, and no data was created. The desktop was left as it was.

Lane D6. Source: NextDm `unified/src/csharp_nextdm/DataCareNext/MS_YEAR.cs`. `BtnSave_Click` is the same in the
authority source `unified/src/csharp/DataCareNext/MS_YEAR.cs` (diff of :1140-1402 is empty), so the line numbers are the same in both.

### Short answers

| # | Question | Answer | Measured / source |
|---|---|---|---|
| 11 | Party/SALES balance in the new year after Year Create + Ac Balence | **BLOCKED**: Year Create was not run (see below) | source `MS_YEAR.cs:1313-1320`, `:1384-1387`; file check of `C:\DataCareNextS\SqlData` |
| 12 | AC_DATA CO_BOOK='000' rows in the new year: initially, after Party Opening save, after Data Refresh > Account | **BLOCKED**: no new-year database exists | as above |
| 13 | Edit an old-year voucher: does the new-year opening change before or only after re-running Ac Balence? | **BLOCKED** | as above |

### Before-state (read-only SQL, 22 Dec 2026)

- `sys.databases`: master, tempdb, model, msdb, **Next23**, **NextMain**, **Next21**, **R24** (`datacare-lab\realdata\R24.mdf`),
  **R25** (`datacare-lab\realdata\R25.mdf`). There is no database named Next24.
- NextMain `YEAR_MAST`: one row `01 | 2023-2024 | 01/04/2023 | 31/03/2024 | OLD_METHOD Y | 04 | ABC`.
- Next23 `YEAR_MAST`: `01` 2021-2022, 2022-2023, 2023-2024 (all OLD_METHOD Y, month 04, ABC).
- NextMain `CO_MAST`: `01 DATACARE SOFTECH`, CO_TYPE empty, ALTER_YEAR `N`.
- `C:\DataCareNextS\SqlData` (not attached to SQL Server): `Next23.BAK` (8,278,528, 01-04-2024), `Next24.BAK`
  (7,821,824, 21-04-2025), **`Next24.mdf` (38,076,416) / `Next24.ldf` (16,973,824), 25-03-2025**, **`Next25.mdf`
  (22,872,064) / `Next25.ldf` (10,420,224), 22-01-2026**, `NextMain.BAK` (3,101,184, 21-04-2025), NextImage.mdf/.ldf/.rar.
  Next24.mdf/.ldf have exactly the sizes of `realdata\R24.mdf/.ldf`, and Next25 has exactly the sizes of R25. The contents
  differ from byte 8195 onwards, which is header pages that change once a file is attached. So these are very likely the
  real-data originals.

### What Year Create would do here (source, NextDm = authority)

Company 01 is on the normal path: `MsAlterYear` = CO_MAST.ALTER_YEAR = `N` (`MS_OPNCOMP.cs:475`), and `MCo_Type` =
CO_TYPE is empty, so it is neither P nor B (`MS_OPNCOMP.cs:471`). Typing year `2024-2025` and pressing Save does this, in order:

1. `flag = true`, because NextMain YEAR_MAST has no row `CO_YEAR='2024-2025'` for any company (`:1164-1169`).
2. `DELETE` + insert of YEAR_MAST `01 | 2024-2025 | OP/CL date | OLD_METHOD Y | month | user`, in **NextMain** (`:1179`,
   `:1183-1201`) **and in the current year database Next23** (`:1180`, `:1211-1229`).
3. Target database name `Next` + Mid("2024-2025",3,2) = **`Next24`**, file `DirectoryPath\SqlData\Next24.mdf` =
   `C:\DataCareNextS\SqlData\Next24.mdf` (`:1313-1318`).
4. `if (Dir(text2) == "")` (`:1320`): **that file exists, so the whole create block is skipped**. No backup, no
   `CREATE DATABASE`, no restore.
5. `MCo_year = "2024-2025"`, `SqlData = "Next24"`, `DataConYear()` points the data connection at database `Next24` (`:1373-1386`,
   `DC_Main.cs:1030-1043`). Then `DeleteOldYear_Data()` (`:1387`, body `:1403-1501`) runs ~95 statements
   `DELETE FROM <AC_DATA, SL_DATA, MAIN_STOCK, ...> WHERE CO_YEAR <> '2024-2025'`, plus `DELETE FROM BANK_RECONCILE`,
   `ROJMEL_BAL`, `TEMP_*`, and `USER_DATA` / `USER_REQUEST WHERE CO_CODE <> '01'`, against whatever database is called Next24.
   Today Next24 is not attached, so these would fail to connect. If that file were ever attached (DC_Main.cs:1011-1013 has
   a `CREATE DATABASE ... FOR ATTACH` from `MsSqlDataPath + SqlData + ".mdf"` on a connection failure), the deletes
   would wipe every non-2024-25 row of that real-data file.
6. `New Year are Created...Now ReOpen Sofware...`, then **`Application.Exit()`**: the desktop closes in Add mode (`:1388`, `:1397-1400`).

So the year would be registered in NextMain and Next23, but backed by the real-data file (or by nothing). That breaks both
rules of the brief: it would touch a database other than a new one for company 01, and the Ac Balence / Data Refresh steps would then
run on it.

The path that actually creates a new database (only when `SqlData\Next24.mdf` does not exist) would also touch other files:
- It **deletes** `SqlData\Next23.BAK` (the 01-04-2024 file) and writes a new `BACKUP DATABASE Next23 ... WITH COPY_ONLY` to it (`:1322-1326`).
- It **deletes** `SqlData\NextMain.BAK` (the 21-04-2025 file) and writes a new `BACKUP DATABASE NextMain` to it (`:1327-1332`).
- It runs `CREATE DATABASE Next24` on `SqlData\Next24.mdf/.ldf`, then `RESTORE ... REPLACE` from `Next23.BAK` FILE=1, then 2× `DBCC SHRINKDATABASE` (`:1333-1353`).
- So the new year is a full copy of Next23 (all companies in it), cut down by `DeleteOldYear_Data`.

### What would unblock it (for the lead / owner to decide; not done)

Either option changes files that this lane is not allowed to touch:
- Move `C:\DataCareNextS\SqlData\Next24.mdf/.ldf` out of `SqlData`.
- Copy `Next23.BAK` and `NextMain.BAK` aside first, so the create path can delete and rewrite them.

With both done, Year Create would create a genuinely new `Next24` from a fresh backup of Next23. Afterwards, the files
would be moved back and the lab Next24 database dropped or kept under another name. Other routes need settings changes
(for example `ALTER_YEAR = 'Y'` → database `Next2404`, `:1236-1252`), which are also not allowed in this lane.

### Data created

None. No vouchers, masters, databases, YEAR_MAST rows or files. The desktop lock was not taken.

### Incidents

None.
