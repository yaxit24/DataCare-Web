# Win(2) real data round 5: R4 replay on main bcf80d8f (21 Dec 2026, aggregates only)

Real 2024-25 (R24) and 2025-26 (R25) desktop copies replayed into the web built from `main` **bcf80d8f** (contains
#511 B252-B256, #495, #491, #493, #500, #501, #503, #504, #506). Aggregates only: counts, column names, book codes and
LEDR_KEY slot codes; no customer data. Earlier real-data rounds are in [WIN2-VERIFY-2](WIN2-VERIFY-2.md),
[WIN2-VERIFY-3](WIN2-VERIFY-3.md) and [WIN2-VERIFY-4](WIN2-VERIFY-4.md); round 5's web and desktop lanes are in
[WIN2-VERIFY-5](WIN2-VERIFY-5.md).

## Summary

- **R24:** 685 vouchers / 678 replayed / 7 refused (unchanged); 2,615 differences (R3 2,493), of which **2,487 are
  listed build differences** and 128 other; 571 vouchers clean excluding listed differences. The total rose only because
  purchases now use the source numbering (B255 decision), which lists every older-build purchase key.
- **R25:** purchase ledger and day book exact; 7 differences on 3 vouchers (R3 8).
- **Verdicts:** B252 PASS, B253 PARTIAL (B257), B254 PASS, B255 PASS (web), B256 PARTIAL (B259), G59 PASS (linked URD
  purchases sent: 16 inside 15 sales, OLD_GL / BILL_OS 0), B240 B241 B242 B245 B26 part 1 B29 PASS, G47 unchanged
  (wholesale, purchase, sales-order without differs).
- **New rows:** B257 (Sales KR_NET_WT with stones), B258 (Wh Sales hidden LType keeps the tag's LBR_TYPE), B259
  (replay oracle gaps). B258 refines the D2 answer in WIN2-VERIFY-5: the desktop blanks the hidden cells the Enter walk
  crosses, not every hidden cell.

## New plan rows

| ID | Gap | WP |
|---|---|---|
| B257 | Sales KR_NET_WT with stones subtracts KR_CON_WT, which the desktop never saves | WP-T3 |
| B258 | Wh Sales: hidden LType blanked after a tag pick; the desktop keeps the tag's LBR_TYPE | WP-T4 |
| B259 | Replay oracle: BOOK_NAME of books renamed with OLD twice, and paired purchase day-book renumbering, not listed | WP-D2 |

## Real data R4 (aggregates only)

## REALDATA-R4: real-year replay on main bcf80d8f (lane R4, 21 Dec 2026)

Aggregates only (counts, match %, difference codes, table/column names, book codes, LEDR_KEY slot codes). No party names, phones,
addresses, item text or party-linked amounts. Lab build `C:\Users\DELL\wt\lab-build\web` at main **bcf80d8f** (contains #511
B252-B256, #495, #491, #493, #500, #501, #503, #504; does NOT contain #498 = 7e9311de, merged on origin/main after the build),
untouched (`git status` 0 lines). Desktop copies R24 (2024-25) and R25 (2025-26) via `replay_ro` (password by file, never printed).
Replay output under `C:\Users\DELL\datacare-lab\realdata\out\` only. Note: the oracle's own `REPORT.md` (in `out\`) prints the
refusal text of the order-advance 409 verbatim, which contains a party name; it stays in `out\` and is not copied anywhere.

### Step 1: cluster 55497 for bcf80d8f

- Same isolated PG16 cluster (`realdata\pg`, 127.0.0.1:55497, native binaries, no Docker), `pg_ctl start -w`.
- `prisma migrate deploy` (from `web/packages/db`, URLs from `scripts\pgenv.sh`, never printed): 72 migrations, **none pending**
  (bcf80d8f adds no migration over acd11820).
- `node scripts\setup-pg.cjs roles` + `verify`: `{ ok: true, rls: true }`; system identifier 7721372530541208104 (unchanged).
- Replay unpatched: `scripts\run-replay.sh R24 2024-2025 out\r24-r4` (no `--book`, 90 s replay), `scripts\run-replay.sh R25 2025-2026 out\r25-r4`.
- New aggregate helpers (no values printed) in `realdata\scripts\`: `split.mjs` (per family: field differences listed build vs
  other, cases clean excluding listed build differences; uses the build's own `groupDifferences`), `cols.mjs` (per table.column),
  `b29.mjs` (ledger shape), `keytrans.mjs` (LEDR_KEY slot-code transitions), `probe.mjs` (value-shape classes), `krnet.cjs` (B253 formula test).

### Step 2: full R24 replay, bcf80d8f vs R3 (acd11820)

685 vouchers, **678 replayed**, 214,352 fields compared, **2,615 differences** (R3: 685 / 678 / 216,002 / 2,493). Refusals **7** (same 7:
RATE CUT 5 `WholesaleSaleValidationError`, RATE CUT 1 `RateCutValidationError`, SALES 1 409 `order-advance-confirm`). Context load
39,044 rows / 64 tables, 0 refused. Cases matched exactly 317/678 (R3 319). No build errors.

The difference count went UP by 122 although no defect grew: #511 moved the web purchase ledger/day book to the **source** numbering
(B255 decision), so every R24 purchase (older-build data) now differs in AC_DATA.LEDR_KEY (111 legs, 51 vouchers; R3: 8 legs, 4
vouchers) and in ROJ_MEL_DATA keys. The oracle lists the AC_DATA ones as build differences; see the split below.

#### Totals by voucher type, with the new oracle classification

"Listed" = a difference the build's oracle classifies as a desktop build difference (`FIELD_BUILD_DIFFERENCES`,
`KNOWN_BUILD_DIFFERENCES`, `buildDifferenceOf`, the purchase key-role maps); "other" = everything else. "Clean excl. listed" = replayed
vouchers whose every difference group is listed.

| Family | Vouchers | Replayed | Refused (R3) | Matched exactly R3 -> now | Differences R3 -> now | of which listed | of which other | Clean excl. listed (R3 under the new classifier) |
|---|--:|--:|--:|--:|--:|--:|--:|--:|
| CASH/BANK | 289 | 289 | 0 (0) | 241 -> 241 | 48 -> 48 | 48 | 0 | **289/289** (289) |
| CONTRA | 37 | 37 | 0 (0) | 36 -> 36 | 1 -> 1 | 0 | 1 | 36/37 (36) |
| FINE JV | 14 | 14 | 0 (0) | 14 -> 14 | 0 -> 0 | 0 | 0 | 14/14 (14) |
| WH SALES | 15 | 15 | 0 (0) | 3 -> **2** | 28 -> **32** | 28 | **4** | 11/15 (15) |
| SALES ORDER | 42 | 42 | 0 (0) | 7 -> 7 | 36 -> 36 | 36 | 0 | 42/42 (42) |
| SALES | 189 | 188 | 1 (1) | 0 -> 0 | 2,257 -> 2,250 | 2,172 | 78 | 131/188 (128) |
| PURCHASE | 74 | 74 | 0 (0) | 1 -> **0** | 115 -> **240** | 195 | 45 | 29/74 (47) |
| RATE CUT | 25 | 19 | 6 (6) | 17 -> 17 | 8 -> 8 | 8 | 0 | 19/19 (19) |
| **Total** | **685** | **678** | **7 (7)** | 319 -> 317 | 2,493 -> 2,615 | **2,487** | **128** | 571/678 (590) |

Plus row/table-level items that are not field differences: PURCHASE book 043 AC_DATA / MAIN_STOCK / ROJ_MEL_DATA not written by the web
(23 vouchers, 56 / 25 / 27 rows, P3 = B240 data shape, unchanged); PURCHASE ROJ_MEL_DATA unpaired rows in 20 non-043 vouchers (50
desktop / 50 web rows) = **listed** ("known rows", B255 role map); PR_IDTL unpaired 6 vouchers (13/13 rows) = listed (B256 pairs
without AC_CODE); SALES ORDER 4 extra MADJ rows = listed.

#### The 128 "other" differences, by cause

| # | Family / table.column | Vouchers (fields) | Defect or not | Detail |
|---|---|--:|---|---|
| O1 | SALES TEMP_BOOK_DATA.BOOK_NAME | 54 (54) | ORACLE GAP (data) | book 026: the name at save already carried one 'OLD', the current R24 BOOK_DATA name carries two (lengths 16 -> 20). `renamedOld` (lib.mjs) refuses when the name at save already contains OLD. Book 027 (25 vouchers, no OLD at save) is now listed. Finding R4-01. |
| O2 | PURCHASE TEMP_BOOK_DATA.BOOK_NAME | 23 (23) | ORACLE GAP (data) | book 043, same shape (one OLD at save, two now; 17 -> 21). R4-01. |
| O3 | PURCHASE ROJ_MEL_DATA.LEDR_KEY (value, paired rows) | 22 (22) | ORACLE GAP (B255 renumbering) | slot transitions: party 08 -> 13 (10 rows), kasar 11 -> 16 (2), line metal 14 -> 20 (10). Exactly the oracle's own `PURCHASE_DAY_BOOK_ROLES` (data 08/11/14 = source 13/16/20), but the role map is applied only to UNPAIRED rows (`KNOWN_BUILD_DIFFERENCES` `pairs`); when the rows pair on content and only LEDR_KEY differs, `fieldBuildDifferenceOf` handles AC_DATA LEDR_KEY only. Finding R4-01. |
| O4 | SALES SL_DETL.KR_NET_WT + MAIN_STOCK.KR_NWT | 6 (12) | 2 lines WEB (R4-02), 4 lines harness | see B253 below. |
| O5 | WH SALES RATE_CUT_ISU.LBR_TYPE | 4 (4) (+ R25 1) | NEW from #495, low | desktop 'N' -> web ''. Finding R4-03. |
| O6 | SALES SL_DETL / MAIN_STOCK VCH_SRNO 3+3, KR_FINE 1+1, KR_NAME 1 | 3 (9) | ADAPTATION (R3 S8) | stale tag cells on untagged lines; unchanged. |
| O7 | SALES SL_DETL.TAG_GWT / TAG_NWT | 1 (2) | DATA (R3 S4 tagged line) | unchanged. |
| O8 | SALES SL_DETL.TOT_AMT | 1 (1) | DATA (R3 S10) | unchanged. |
| O9 | CONTRA CONTRA_DATA.CRDR_TYPE | 1 (1) | known low (R3 C1) | unchanged. |

So the real web residue of the full R24 run is: R4-02 (2 sale lines, KR_NET_WT with stones), R4-03 (4 + 1 Wh Sales lines, LBR_TYPE text),
the known R3 S8/S10/C1 items. Everything else is oracle classification (R4-01) or data. If R4-01 were fixed, PURCHASE would read 51/51
non-043 clean excl. listed and SALES 185/188.

Grouped list: `out\r24-r4-groups.md`.

#### R25 full replay (3 vouchers)

3 vouchers, 3 replayed, 1,334 fields, **7 differences** (R3: 8), 0 refused, 0 matched exactly.
- PURCHASE 1: **AC_DATA 3/3 and ROJ_MEL_DATA 3/3 rows, 0 differences** (R3: LEDR_KEY 2 legs + 2 unpaired day-book rows). Left: MAIN_STOCK
  TBL_CODE '001' -> '' (1) and ITM_DISC text '0.000000' -> '0' (1, harness text form), plus the same 16 PR_DATA / PR_DETL columns missing in the web schema.
- WH SALES 2: MAIN_STOCK.ITM_DISC text form (2), TBL_CODE 1 / ITM_SIZE 1 (listed), RATE_CUT_ISU.LBR_TYPE 'N' -> '' (1, NEW, R4-03), plus
  column-missing RATE_CUT_DATA.RE_TRFR, RATE_CUT_ISU.FIX_WEST_PRC, RATE_CUT_REC.ITM_STYLE.

### Step 3: plan rows B252-B256

| Row | Verdict | Aggregate evidence |
|---|---|---|
| **B252** purchase cheque / kasar legs | **PASS** | R24 AC_DATA.LEDR_KEY slot transitions (data -> web): cheque 12 -> 18 and 13 -> 19 (2 vouchers), kasar 18 -> 24 and 19 -> 25 (2 vouchers), cash 16 -> 22 / 17 -> 23 (11). No web purchase key in 55/56 any more (R3: 4 vouchers / 8 legs on 55/56). All four vouchers' legs are classified by the oracle as the same role (cheque.party/account, kasar.party/account), amounts and accounts pair. |
| **B253** sales KR_NET_WT default | **PARTIAL** | SL_DETL.KR_NET_WT differing lines 9 -> 6 (vouchers 9 -> 6). The 4 untagged lines with no stones where the desktop stored Gr Wt and the web wrote Net Wt now MATCH. Left: 4 tagged lines (harness sends the tag value, R3 S7b, unchanged) and **2 untagged lines with stone rows**, where desktop KR_NET_WT = Gr Wt - sum(stone KR_WT x IT_CON_PRC) and the web writes Gr Wt; one of the two matched in R3 (old default Net Wt happened to equal it), so it is a small regression for lines with stones. Cause: the web subtracts the stones' `KR_CON_WT`, which the desktop never saves (R24 SL_IDTL KR_CON_WT = 0 on 103/103 rows; KR_WT <> 0 on 16). Finding **R4-02**. |
| **B254** cash-back sale BILL_OS / extra row 03 | **PASS** | SALES SL_DATA.BILL_OS differences 1 -> 0; SALES ROJ_MEL_DATA 552 desktop / 552 web rows (R3 552 / 553), 188/188 vouchers with every day-book field matching (R3 187). |
| **B255** purchase source numbering | **PASS** (web); oracle gap R4-01 | R25 (newer desktop build = source): purchase AC_DATA 3/3 and ROJ_MEL_DATA 3/3 rows with **0 differences** (R3: leg 09 -> 03, fine 29 -> 21, day-book 13/20 unpaired). R24 (older build): AC_DATA.LEDR_KEY 111 legs / 51 vouchers all listed as same-role renumbering (purchase 03 -> 09, tax 06 -> 12, TCS 07 -> 13, cheque, cash, kasar as above, line fine 21 -> 29: 42 legs / 25 vouchers); ROJ_MEL unpaired rows in 20 vouchers listed ("known rows"); 22 vouchers whose day-book rows pair on content with only LEDR_KEY renumbered (party 08 -> 13, kasar 11 -> 16, metal 14 -> 20) are NOT listed (R4-01). Hallmark inside leg 01 (16/17) and silver fine leg 30: no R24 / R25 purchase reaches them (no transition to 16/17/30 in either year), not exercised by real data. |
| **B256** oracle build-difference rows + G59 | **PARTIAL** | Listed now: MAIN_STOCK.ITM_LOT sales 188 / purchase 50, RATE_WITH 185, TAG_GWT/TAG_NWT 125, OTH_AMT 61, TBL_CODE 19, LBR_TYPE 1, PR_IDTL.AC_CODE 7 (+ the 6 unpaired PR_IDTL vouchers), type-13 IT_TYPE/SIGN/ITM_FINE/ITM_RATE on RATE CUT 2 and WH SALES 1, BOOK_NAME 73 vouchers (CASH/BANK 48, SALES 25 = book 027); LBR_AMT note now cites TR_SALE.cs:15223. Not listed: TEMP_BOOK_DATA.BOOK_NAME of books 026 (54 sales) and 043 (23 purchases), whose name at save already carried an 'OLD' and got a second one (R4-01); purchase day-book paired-row LEDR_KEY (22, R4-01). G59: PASS, see below. |

#### G59 as the row gives it: `run-replay.sh R24 2024-2025 out\r24-g59-r4 --book "RATE CUT,SALES ORDER,SALES"`

330 vouchers (R3: 256): the run now brings **PURCHASE (74)** with SALES, "16 linked URD purchase(s) replay inside their sale", 323 replayed,
154,166 fields, 2,534 differences, 7 refused (same 7). SALES 0/188 exact, 131/188 clean excl. listed; SALES ORDER 7/42 (42/42 excl. listed);
RATE CUT 17/19 (19/19 excl. listed); PURCHASE 0/74 (29/74 excl. listed, R4-01). The SALES and PURCHASE per-column breakdown is
**identical** to the full run, and the 15 linked sales show **0** differences in SL_DATA.OLD_GL / OLD_GL_AMT / BILL_OS,
BILL_OS_DATA.REC_AMT and ROJ_MEL_DATA (R3 G59: OLD_GL 15, OLD_GL_AMT 15, BILL_OS 16, REC_AMT 15, DR_AMT 7, row-count 9). Verdict G59: **PASS**.

### Step 4: re-checks

#### B29 (ledger / day-book shape), R24 full run

| Family | Table | Vouchers | Desktop rows | Web rows | All fields match | Match excl. listed build diffs | Unpaired desktop / extra web rows (vouchers) |
|---|---|--:|--:|--:|--:|--:|--:|
| CASH/BANK | AC_DATA | 289 | 750 | 750 | 289 | 289 | 0 / 0 (0) |
| CASH/BANK | ROJ_MEL_DATA | 289 | 518 | 518 | 289 | 289 | 0 / 0 (0) |
| CONTRA | AC_DATA / ROJ_MEL_DATA | 37 | 74 / 74 | 74 / 74 | 37 / 37 | 37 / 37 | 0 / 0 (0) |
| CONTRA | CONTRA_DATA | 37 | 74 | 74 | 36 | 36 | 0 / 0 (0) (C1 text) |
| FINE JV | AC_DATA / CONTRA_DATA / ROJ_MEL_DATA | 14 | 28 each | 28 each | 14 | 14 | 0 / 0 (0) |
| WH SALES | AC_DATA | 15 | 38 | 38 | 15 | 15 | 0 / 0 (0) |
| WH SALES | ROJ_MEL_DATA | 15 | 32 | 32 | 14 | 15 | 0 / 0 (0) |
| SALES ORDER | AC_DATA | 39 | 81 | 81 | 39 | 39 | 0 / 0 (0) |
| SALES ORDER | ROJ_MEL_DATA | 42 | 55 | 59 | 38 | 42 | 0 / 4 (4) (listed MADJ) |
| SALES | AC_DATA | 188 | 1,013 | 1,013 | 0 | **188** | 0 / 0 (0) |
| SALES | ROJ_MEL_DATA | 188 | 552 | **552** (R3 553) | **188** (R3 187) | 188 | **0 / 0** (R3 0 / 1) |
| RATE CUT | AC_DATA | 19 | 70 | 70 | 19 | 19 | 0 / 0 (0) |
| RATE CUT | ROJ_MEL_DATA | 19 | 50 | 50 | 17 | 19 | 0 / 0 (0) |
| PURCHASE | AC_DATA | 74 (51 + 23 book 043) | 199 | 143 | 0 (R3 47) | 51 (all non-043) | 56 / 0 (23 = P3) |
| PURCHASE | ROJ_MEL_DATA | 74 | 142 | 115 | 9 (R3 51) | 29 (+22 = R4-01) | 77 / 50 (43: 23 P3, 20 listed) |

Verdict B29: **PASS**. Every family's ledger and day-book shape matches except: Contra 1 CRDR_TYPE text, Sales Order 4 listed MADJ rows,
book 043 data shape (P3). The S11 extra Sales row is gone (B254). The Purchase "all fields match" drop is the B255 renumbering of older-build
data (all AC_DATA legs listed; 22 day-book vouchers wait on R4-01).

#### B241 (one Wholesale, one Rate Cut voucher)
No amount difference in any WH SALES or RATE CUT voucher (WH SALES differences are only listed TBL_CODE / ITM_LOT / ITM_SIZE / type-13 and
the 4 LBR_TYPE text cells of R4-03; RATE CUT only the 2 listed type-13 rows). Verdict: **PASS** (holds).

#### B242 (Rate Cut day-book names)
RATE CUT ROJ_MEL_DATA.AC_NAME 0 differences; 50/50 rows paired. Verdict: **PASS** (holds).

#### B26 part 1 (linked URD purchases)
16 linked purchases replayed inside their 15 sales (all REPLAYED, 0 refused) in both the full run and G59. On the 15 sales: OLD_GL, OLD_GL_AMT,
BILL_OS, BILL_OS_DATA, ROJ_MEL_DATA, AC_DATA 0 non-listed differences. Book 043: PR_DATA / PR_DETL match; AC_DATA 56 / MAIN_STOCK 25 /
ROJ_MEL_DATA 27 stored rows not written by the web (P3, B240 data shape, unchanged); TEMP_BOOK_DATA.BOOK_NAME 23 (R4-01). Verdict: **PASS** (sale side), unchanged.

#### As-stored account check per family (`scripts\runacct.sh R24 2024-2025 r24-asstored4`, `R25 2025-2026 r25-asstored4`)

| Family | total | match | differs | unverified (reason: count) | vs R3 |
|---|--:|--:|--:|---|---|
| cash-bank / contra / fine-jv / party opening | 289 / 37 / 14 / 108 | all | 0 | 0 | same |
| sales-order | 42 | 38 | 0 | 4 (scheme settlement not re-derived) | same |
| wholesale | 40 [R25 2] | 37 [2] | 3 [0] | 0 | same: the 3 type-13 rows (SIGN 3, IT_TYPE 3, ITM_FINE 2, ITM_RATE 2) |
| sales | 189 | 0 | 189 | 0 | same (older-build leg numbering, identical key-shape counts) |
| purchase | 51 [R25 1] | **0** [**1**] | 0 | **51** (older shape, unsupported ledger numbering: 49; Purc_GST requires BOOK_TYPE T: 2) [R25 0] | R3: 45 match / 6 unverified [R25 0 / 1 unverified]. Expected effect of B255: `purchaseRefresh.ts:163-164` now recognises the source tails, so the newer R25 purchase verifies and MATCHES, while every R24 (older-build) purchase is refused as "older shape" (never `differs`, so Data Refresh leaves them untouched). Recorded as R4-04 (note). |
| sales-return / order-cancel | 1 / 1 | 0 | 0 | 1 / 1 | same |

B245: wholesale MAIN_USER 0 and AC_NAME 0 in both years (37/40 R24 with the 3 type-13 rows left, 2/2 R25). Verdict: **PASS** (holds).

#### G47 stock check per area (as stored), bcf80d8f

Note: #498 (Stock repair Apply on for wholesale, purchase, sales-order) is commit 7e9311de, merged on origin/main AFTER bcf80d8f; the lab
build does not contain it. The check itself (read-only) is what was run.

R24 (match / minor / differs): sales 0/0/189 (267 keys onlyStored/onlyExpected, unchanged); sales-return 0/1/0; **wholesale 0/15/0**;
**sales-order 34/3/0**; **purchase 1/50/0**; tag-opening 0/0/93 (1,359 keys, unchanged); tag-cancel 0/1/0; **item-opening 0/3/0 (R3: 0/0/3,
71 key mismatches -> 0; minor TBL_CODE / ITM_LOT / ITM_DISC 72 rows)**, a gain from #500. `minor` columns of the three Apply areas unchanged
(MAIN_STOCK ITM_LOT / ITM_DISC / TBL_CODE, wholesale ITM_SIZE 1). R25: identical to R3 (wholesale 2/0/0, purchase 1/0/0, tag-opening 3/0/0).
Verdict G47: wholesale, purchase and sales-order still show **no `differs`** in either year: the evidence #498 relies on holds on this build.

#### Type-13 rows
Unchanged from R3 (R24: 2 Rate Cut rows with fine and SIGN '-', 1 Wholesale row SIGN '-' no fine; R25: 0). In the replay they are now
listed (RATE CUT 2, WH SALES 1); in the as-stored check they remain the 3 wholesale `differs` (that check has no build-difference list).

### Findings

#### R4-01 [B] Replay oracle — BOOK_NAME rule misses books whose name already carried OLD; purchase day-book renumbering on paired rows not listed
- Severity: low (harness only; 99 vouchers / 99 fields shown as defects that are data or the decided B255 renumbering)
- Scenario (exact, repeatable): `scripts\run-replay.sh R24 2024-2025 out\r24-r4` on bcf80d8f (no `--book`); `node scripts\cols.mjs out\r24-r4 SALES|PURCHASE`, `node scripts\probe.mjs out\r24-r4 SALES TEMP_BOOK_DATA BOOK_NAME`, `node scripts\keytrans.mjs out\r24-r4 PURCHASE ROJ_MEL_DATA`.
- Desktop (expected): (a) `TEMP_BOOK_DATA.BOOK_NAME = FormName` at save (TR_SALE.cs:15181). R24 books 026 and 043: the name at save already contained one 'OLD' (TEMP_BOOK_DATA lengths 16 / 17, one OLD), the current BOOK_DATA name contains two (lengths 20 / 21; CUR_USE 'N'): the book was renamed with 'OLD ' added a second time after the year. (b) Purchase day book of the older build: party 08, kasar 11, line metal 14; source Purc_Rojmel party 13, kasar 16, metal 20 (Ac_Rojmel.cs:136-173), the numbering the fixing session chose (B255).
- Web (actual): (a) `integration/replay/lib.mjs:1550` `renamedOld` returns false whenever the name at save contains OLD, so 54 SALES (book 026) and 23 PURCHASE (book 043) BOOK_NAME differences stay "value" (book 027, no OLD at save, 25 vouchers, is listed). (b) 22 purchase vouchers whose day-book rows pair on content with only LEDR_KEY renumbered (08 -> 13: 10 rows, 11 -> 16: 2, 14 -> 20: 10) are "value": the role map `PURCHASE_DAY_BOOK_ROLES` (lib.mjs:1460) is used only for UNPAIRED rows (`KNOWN_BUILD_DIFFERENCES` entry, lib.mjs:1531-1546), and `fieldBuildDifferenceOf` (lib.mjs:1556-1572) tests LEDR_KEY role only for AC_DATA.
- Evidence: aggregate counts above; no screenshots (replay lane, no GUI).
- Edition check: n/a (oracle).
- Needed: (a) accept the current name = name at save with one more 'OLD' word, also when the name at save already holds one (compare after removing one OLD from the current name, whitespace-normalised); (b) in `fieldBuildDifferenceOf`, treat PURCHASE ROJ_MEL_DATA.LEDR_KEY like AC_DATA: listed when `keyRole(desktop, PURCHASE_DAY_BOOK_ROLES.desktop) === keyRole(web, PURCHASE_DAY_BOOK_ROLES.web)`. Why: the R24 report would show PURCHASE 51/51 non-043 and SALES 185/188 clean excluding listed differences, so real defects stand out.
- Fix hint: `web/apps/api/integration/replay/lib.mjs` `renamedOld` and `fieldBuildDifferenceOf`; tests in `test/replayBuildDifferences.test.ts`.
- How to verify the fix: rerun the R24 full replay; `REPORT.md` "Desktop build differences" lists TEMP_BOOK_DATA.BOOK_NAME SALES 79, PURCHASE 23 and PURCHASE ROJ_MEL_DATA.LEDR_KEY 22; `split.mjs` other: SALES 24, PURCHASE 0.
- Plan check: B256 (this is its BOOK_NAME item, partly done: books renamed once pass, books renamed twice do not) and B255 (oracle side); not covered as written.

#### R4-02 [B] Sales — B253 KR_NET_WT default subtracts the stones' KR_CON_WT, which the desktop never saves
- Severity: low (karigar net weight in SL_DETL.KR_NET_WT and MAIN_STOCK.KR_NWT; no money, no customer stock)
- Scenario (exact, repeatable): R24 full replay (above); `node scripts\krnet.cjs <out\r24-r4>`: untagged sale lines with stone rows (SL_IDTL) and KR_WT <> 0.
- Desktop (expected): stone grid cell 21 KrConWt = KrWt (cell 20) x conversion (cell 12) (TR_SALE.cs:8571-8573); cell 42 KrOthWt = sum of cell 21, cell 43 KrNwt = Gr Wt - cell 42 (:8623-8636, :10444). The save writes cell 20 as `KR_WT` and cell 12 as `IT_CON_PRC` but **no KR_CON_WT** (SL_IDTL save TR_SALE.cs:15595-15625). R24: SL_IDTL KR_CON_WT = 0 on 103/103 rows, KR_WT <> 0 on 16. On both differing lines the stored KR_NET_WT = Gr Wt - sum(KR_WT x IT_CON_PRC).
- Web (actual): `apps/api/src/modules/sales/saleKarigarWeight.ts:15` sums `s.KR_CON_WT` of the stones (0 as stored, and 0 after any reopen of a desktop sale), so KR_NET_WT = Gr Wt on 2 lines / 2 vouchers (one of them matched on acd11820, where the old Net Wt default happened to equal it). Called from `sales.ts:1209`.
- Evidence: KR_NET_WT 2 untagged lines (desktop matches Gr - sum(KR_WT x IT_CON_PRC), web matches Gr - sum(KR_CON_WT) = Gr); the 4 no-stone lines of R3 are fixed.
- Edition check: the stone grid (mSG_IDTL) and KrNwt are not behind a Pro/registration branch in TR_SALE.
- Needed: KrOthWt per stone = KR_WT x IT_CON_PRC when both are non-zero (else 0), rounded to 3 dp, summed per line; KR_NET_WT = Gr Wt - that total (3 dp). Use KR_CON_WT only if the web itself computes it the same way. Why: karigar weight/fine reports and the karigar stock column follow the desktop.
- Fix hint: `saleKarigarWeight.ts` (`saleKarigarNetWt`).
- How to verify the fix: R24 replay; SALES SL_DETL.KR_NET_WT and MAIN_STOCK.KR_NWT differences = 4 lines (the tagged S7b ones only); a db test with one stone KR_WT 0.5, IT_CON_PRC 1, Gr 10 -> KR_NET_WT 9.5.
- Plan check: B253 (PARTIAL; this is its remaining case).

#### R4-03 [B] Wh Sales — #495 blanks the hidden LType cell, the desktop keeps the tag's LBR_TYPE
- Severity: low (text code on lines without labour; no amount)
- Scenario (exact, repeatable): R24 and R25 full replays; `node scripts\probe.mjs out\r24-r4 "WH SALES" RATE_CUT_ISU LBR_TYPE`.
- Desktop (expected): the real company hides LType on WH_ISU (COL_MAST YES_NO 'N' in R24 and R25). Stored RATE_CUT_ISU.LBR_TYPE: R24 20 tagged issue lines, 16 '' and 4 'N' (June 2024 and March 2025); R25 1 tagged line 'N' (December 2025, newest build), its tag's BAR_DETL.LBR_TYPE 'N'. Tag pick fills cell 34 from the tag (TR_WH_SALE.cs:10702, AprTag :10076) and the save writes `LBR_TYPE = mSG[,34]` (:13112). The R25 row shows that the newer desktop build does not clear the hidden cell 34 after a tag pick; the walk in `MSG_EnterCell` (:8424-8450) blanks the cell it enters at width 0, but the stored data says the tag's value survives.
- Web (actual): `apps/api/src/modules/sales/wholesaleHiddenCells.ts:146` sets `lbrType = ''` for a hidden LTYPE (#495), so 4 R24 + 1 R25 lines differ ('N' -> ''); on acd11820 these 5 matched.
- Evidence: RATE_CUT_ISU.LBR_TYPE differences R24 4 vouchers, R25 1 voucher; LBR_RATE / LBR_AMT 0 on all of them (no labour amount affected).
- Edition check: COL_MAST WH_ISU hiding is the Lite template's column setup; the tag-pick path is common to Lite and Pro.
- Needed: decide with the desktop (D13) whether a hidden LType keeps the tag's LBR_TYPE; the real data of both years (5 of 5 'N' lines from tagged issues, newest build included) says keep it when it comes from the tag. Why: only the stored code; matters for the Data Refresh / as-stored comparison and the reopen.
- Fix hint: `wholesaleHiddenCells.ts` CELL_FIELDS (LTYPE) or the replay oracle as a listed difference if the source walk is confirmed on the live desktop.
- How to verify the fix: R24 / R25 replay: RATE_CUT_ISU.LBR_TYPE 0 differences; WH SALES matched back to 3/15 (R24).
- Plan check: B248 / #495 (blanking hidden Lite cells) — related, differs: that row covers the walk; the real data shows the tag value surviving in LType.

#### R4-04 [note] Data Refresh Account — R24 purchases now "older shape" (unverified) instead of match
- Severity: low (no wrong write: unverified vouchers are never changed)
- As-stored check R24 purchase 45 match / 6 unverified -> 0 match / 51 unverified ("older shape: unsupported ledger numbering" 49), R25 1 unverified -> 1 match. Cause: B255 made `purchasePostingRole` (`purchaseRefresh.ts:163-164`) recognise the source tails; the R24 data is the older build's numbering. Consistent with the B255 decision; recorded so that nobody reads "0 match" as a regression. Needed: nothing unless the owner wants older-build years re-keyed by Data Refresh (then the older numbering map from the replay oracle, `PURCHASE_KEY_ROLES.desktop`, would be the input).

### Coverage
- R24 full replay: done (685 / 678 / 2,615 / 7 refused). R25 full replay: done (3 / 3 / 7 / 0).
- B252 PASS, B253 PARTIAL (R4-02), B254 PASS, B255 PASS (web; oracle gap R4-01), B256 PARTIAL (R4-01), G59 PASS (linked URD purchases sent: 16 inside 15 sales; OLD_GL / BILL_OS 0).
- B240 holds (043 purchases replayed, 0 refusals), B241 PASS, B242 PASS, B245 PASS, B26 part 1 PASS (sale side), B29 PASS, G47 no `differs` on wholesale / purchase / sales-order (R24 and R25; #498 itself not in this build).
- Not exercisable with the real years: purchase hallmark legs 16/17 and silver fine leg 30 (no such purchase in R24/R25).

### Wrap-up
Cluster 55497 stopped (`pg_ctl stop -m fast`; status: no server running). Lab build untouched (`git status` 0 lines). No browser run. Nothing written to
55470, the desktop, Next23 / NextMain or any repo. Outputs: `realdata\out\r24-r4`, `r25-r4`, `r24-g59-r4`, `r24-asstored4`, `r25-asstored4`,
`out\r24-r4-groups.md`, `out\r24-g59-r4-groups.md`; logs `realdata\out-r24-r4.log`, `out-r25-r4.log`, `out-r24-g59-r4.log`, `out-r24-asstored4.log`,
`out-r25-asstored4.log`, `r24-asstored4-*`, `r25-asstored4-*`.
