# Win(2) desktop-vs-web comparison, batch 6, lane C2 (Tran 1: Purchase, Purchase Rtn, Wh Sales): developer findings

Full detail behind the plan rows B217-B219 and U237 of `orchestration/LITE-FINISH-PLAN.md`, and the extensions to B205-B208, G104, U219, U220 and G200. Lab: 2 Dec 2026, Lite desktop (NextDm 12 Jul 2025, company 01, year 2023-24) against web build 74afeb57 (year 2026-27); every claim re-checked against `origin/main` 1b7f9b08 and the Jun 2026 desktop source `unified/src/csharp/DataCareNext/` (the `csharp_nextdm` copy has the same logic, TR_PURC lines about 410 earlier). Findings C2-01..08 were first filed on the old 2020 desktop (plan rows B205-B208, U219-U221, G200) and are only re-checked here.

Setup of both apps: parties `C2 MEHTA` (desktop 000206, web 100206, Local) and `C2 PUNE`; items `999`, `ORG`, `OG`; books `041 Gold Purchase Tax` (BOOK_TYPE T), `043` URD, `048` / `PRT` Purchase Return, `034` / `WHS` Wh Sales. The desktop voucher date must be typed inside 2023-24 (default 02/12/2026 is outside the year).

## Index

| ID | Menu | Title | Severity | Owner WP |
|---|---|---|---|---|
| B217 | Tran 1 > Purchase | Bill discount typed last: desktop keeps Tax Amt at the pre-discount value, web taxes net minus discount (lead decision) | Medium | WP-T1 |
| B218 | Tran 1 > Purchase Rtn | Tag return needs no original on the desktop and carries the tag's labour; web refuses and leaves Making empty | Medium | WP-T1 |
| B219 | Tran 1 > Wh Sales | Employee 001 and Conv % 99.50 defaults are not set or saved | Low | WP-T4F |
| U237 | Tran 1 > Wh Sales | Header Enter order, Date Enter and the West % box | Low-medium | WP-T4F |
| G200 (extended) | Tran 1 > Purchase | Tag grid with generated Tag No, tag rows and the tag fine rule (C2-07, C2-12, C2-13) | High | WP-T1 |
| B206, B207 (confirmed) | Tran 1 > Purchase | Discount: TAX_DATA base and AC_DATA legs (C2-09, C2-10) | High | WP-T1 |

---

<a id="c2-09"></a>
### C2-09 and C2-10 (plan B206 and B207, confirmed on the Lite desktop)

**Scenario:** Purchase, book 041, party `C2 MEHTA`, bill `C2R1`, item `999`, Pcs 1, Gr 100, Net 100, Touch 92, Rate 6000, labour 100/g (L Type G), tax 3 %, Discount 1000, no payment. Desktop keys: Tran 1 > Purchase > `Gold Purchase Tax`; Vch No Enter; date `01/12/2023` Enter; Ref No `C2R1` Enter; Party `000206` Enter; item cells as in `C2.md` C2-10; Esc, Esc to Disc Amt, `1000` Enter, Save. Web: `/txn/purchase`, book 041, Supplier `100206`, Bill No `C2R1`, Discount 1000, same line, Alt+S.

**Desktop expected (Lite, 041/00005):** `TAX_DATA` two rows `NET_AMT 562000, DISC_AMT 1000, TAX_AMT 8430` (source `Ac_Tax.cs:111-132`). `AC_DATA` 5 rows, all `BILL_NO C2R1`: party Cr 578860, Purchase `00008` Dr 562000, GST input `00085` Dr 16860, party Dr 1000, discount `00076` Cr 1000 (`Ac_Ledr.cs:373-480`); `ROJ_MEL_DATA` 4 rows (`Ac_Rojmel.cs:115`).

**Web actual (041/00006):** `TAX_DATA.NET_AMT 561000` with `DISC_AMT 1000` (`purchasePosting.ts:299, :424`); `AC_DATA` 3 rows: party Cr 577830, PURCHASE Dr 561000, GSTINPUT Dr 16830, no discount legs and no BILL_NO (`purchasePosting.ts:52-66`); `ROJ_MEL_DATA` has the 4 desktop-shaped rows, so the web ledger and day book disagree.

**Needed:** as B206 (TAX_DATA NET_AMT before the discount) and B207 (party Cr TOT + DISC, Purchase Dr NET_AMT, discount pair), with BILL_NO on every row (B208). The tax amount itself is B217.

**Verify:** repeat the scenario; `TAX_DATA` NET_AMT 562000 and `AC_DATA` the five rows above (amounts per the B217 decision); ledger equals day book.

**Evidence:** desktop [`r2-p1-disc-desk.png`](../evidence/C2/r2-p1-disc-desk.png), [`r2-p1-saved-desk.png`](../evidence/C2/r2-p1-saved-desk.png); web [`r2-b207-web-before-save-web.png`](../evidence/C2/r2-b207-web-before-save-web.png), [`r2-b207-web-saved-web.png`](../evidence/C2/r2-b207-web-saved-web.png).

---

<a id="c2-11"></a>
### B217 (C2-11) Purchase with a bill discount: Tax Amt 16,860 on the desktop, 16,830 on the web

**Severity / owner:** Medium, lead decision. WP-T1. Effort S.

**Scenario:** the C2-09 / C2-10 scenario above; look at Tax Amt after typing the discount, then save.

**Desktop (expected as observed):** the totals panel after `1000` in Disc Amt shows Net 562000, Disc 1000, Tax Amt **16860**, Total **577860**; `PR_DATA` `TAX_AMT 16860, CGST_TAX 8430, SGST_TAX 8430, TOT_AMT 577860`. Source `TR_PURC.cs:15477-15490` (`BILL_TOTAL`; NextDm `:15060-15070`): `Tax Amt = (Net - Disc) x rate` is recomputed only inside `if (OldNetAmt != Net)`. Typing the discount after the item row does not change Net, so the tax keeps the value from discount 0; editing any item cell afterwards recomputes it on net minus discount (16830). The desktop result therefore depends on typing order. The 2020 build gave 16830.

**Web actual:** `TAX_AMT 16830` (3 % of 561000), `TOT_AMT 577830`, `CGST_TAX / SGST_TAX 8415`.

**Needed:** decision. Recommended: keep the web and record the difference in `docs/handbook/web/desktop-adaptations.md` (tax on the discounted value, order-independent). If parity is wanted, freeze Tax Amt when only the discount changes.

**Fix hint:** `modules/purchase/purchase.ts` totals and `PurchaseEntryForm.tsx` live totals.

**Verify:** after the decision, the scenario gives the agreed Tax Amt and Total on both.

**Evidence:** [`r2-p1-disc-desk.png`](../evidence/C2/r2-p1-disc-desk.png), [`r2-p1-saved-desk.png`](../evidence/C2/r2-p1-saved-desk.png), [`r2-b207-web-saved-web.png`](../evidence/C2/r2-b207-web-saved-web.png).

**Edition check:** same code for every purchase book; Lite book 041 is BOOK_TYPE T.

---

<a id="c2-12"></a>
### C2-12 and C2-13 (plan G200, extended) Purchase tag grid: tag numbers, tag rows and tag fine

**Severity / owner:** High. WP-T1. Effort M. Full build spec: `compare/findings/specs/C2-purchase-tag-grid.md` (screen, flow, number rule with source lines, rows written).

**Scenario:** Book 041, party `C2 MEHTA`, bill `C2T1`, date `01/12/2023`. Desktop item row: ItCode `ORG`, WthStk N, Pcs 2, GrWt 15.5, Touch 91.6, Rate 6000, L Type G, LRate 100 (ItAmt 85188, LAmt 1550, TotAmt 86738), then Esc into the tag grid: row 1 ItCode `ORG` Enter, TagNo fills **ORG00004**, Counter help `001`, Pcs 1, GrWt 10, LRate 100; row 2 TagNo **ORG00005**, GrWt 5.5; Esc, Save. Web: `/txn/purchase`, book 041, line 1 Item `ORG`, Tag typed `ORG00004`, Gross 10, Net 10, Touch 91.6, Rate 6000, Making/g 100; line 2 Tag `ORG00005`, Gross 5.5; Alt+S.

**Desktop expected (041/00006):** tag number = PR_CODE + TAG_TYPE + (Val(location) only when the location is not 00) + 5-digit serial (`NewTagNo`, `TR_PURC.cs:11177-11302`). The serial is the highest `BAR_DETL.TAG_SRNO` of that PR_CODE + TAG_TYPE and location plus 1 when the company type is blank or `P` (`:11225-11228`), otherwise the highest serial in `SRNO_MAST.TAG_NO` (`:11222-11224`); rows already in the grid are bumped past (`:11282-11293`). Rows: `PR_DETL` one row for the item line (`WITH_STOCK N`, `LBR_TYPE G`, `LBR_AMT 1550`, `TOT_AMT 86738`, `ITM_FINE 14.198`); `BAR_DETL` 2 rows (`TAG_NO ORG00004 / ORG00005`, `TAG_SRNO 4 / 5`, `PR_CODE OR`, `TAG_TYPE G`, `TBL_CODE 001`, Gr 10 / 5.5, `LBR_RATE 100`, `LBR_AMT 1000 / 550`, `ITM_FINE = KR_FINE = 10 / 5.5`: the tag grid has no Touch cell, so fine is the tag net weight, `TR_PURC.cs:13375-13393`); `MAIN_STOCK` 2 rows (same fine); `SRNO_MAST` one row per tag (`TAG_SRNO 000004 / 000005`, `:13455-13460`); `AC_DATA` 3 rows (party Cr 89340, Purchase Dr 86738, GST Dr 2602.14, BILL_NO C2T1).

**Web actual (041/00007):** the Tag cell only lists existing tags (`ORG000001-3`); a new tag is typed by hand. Saved `PR_DETL` 2 rows (one per tag, `ITM_FINE 9.16 / 5.038`, `LBR_TYPE N`, `WITH_STOCK` empty), `BAR_DETL` 2 rows with `PR_CODE`, `TAG_TYPE`, `TAG_SRNO`, `TBL_CODE` empty and `ITM_FINE 9.16 / 5.038`, `MAIN_STOCK` fine 9.16 / 5.038. `purchase.ts:775-779` draws `nextTagNoTx` (3-letter prefix, 6 digits: `ORG000007`) only to get `VCH_SRNO` and discards it. Money is equal (89340).

**Needed:** a second grid under the item row (ItCode, TagNo auto, Counter with help, Design, Size, HuId, Pcs, GrWt, LsWt, NetWt, LCode, LType, LbrRate, LbrAmt, OthAmt, PrCost, Mrp, Image, KrCod), the per-product number above (reuse `modules/stock/tagOpeningNumbers.ts`), the per-tag rows above, `WITH_STOCK N` on the item line. Lead decision on tag fine: copy the desktop (tag fine = net weight) or keep touch-based fine as a recorded improvement.

**Fix hint:** `PurchaseEntryForm.tsx` (grid), `purchase.ts:994-1070` (BAR_DETL builder).

**Verify:** the scenario gives `ORG00004`, `ORG00005`, then `ORG00006`; another product starts its own series; the row lists above.

**Evidence:** desktop [`r2-t-itemrow-desk.png`](../evidence/C2/r2-t-itemrow-desk.png), [`r2-t-counterhelp-desk.png`](../evidence/C2/r2-t-counterhelp-desk.png), [`r2-t-row1-desk.png`](../evidence/C2/r2-t-row1-desk.png), [`r2-t-before-save-desk.png`](../evidence/C2/r2-t-before-save-desk.png), [`r2-t-saved-desk.png`](../evidence/C2/r2-t-saved-desk.png); web [`r2-fullgrid-web.png`](../evidence/C2/r2-fullgrid-web.png), [`r2-tag-search-web.png`](../evidence/C2/r2-tag-search-web.png), [`r2-tag-typed-web.png`](../evidence/C2/r2-tag-typed-web.png), [`r2-tag-web-before-save-web.png`](../evidence/C2/r2-tag-web-before-save-web.png), [`r2-tag-web-saved-web.png`](../evidence/C2/r2-tag-web-saved-web.png).

**Edition check:** the grid is on every Lite purchase book; the one customer's registration, `MsTagRpt`, `MsRendomTag`, `MsLastYearTagSires` variants are not taken.

---

<a id="c2-14"></a>
### B218 (C2-14) Purchase Return of a tag: original voucher required, Making/g empty

**Severity / owner:** Medium. WP-T1. Effort M.

**Scenario:** Desktop: Tran 1 > Purchase Rtn > `Purchase Return Gold` (048); date `01/12/2023`; Ref No `C2RT1`; Party `000206`; TagNo `ORG00004` Enter; Enter x12 to the totals (Pcs 1, GrWt 10, NetWt 10, Touch 0, Fine 10, LType G, LRate 100); Rate `6000`; Esc; Save. Web: `/txn/purchase-return`, book PRT, Supplier `100206`, Tag `ORG00004`, Rate 6000, Tax % 0, Alt+S.

**Desktop expected (048/00002):** no Purc Bill needed. `PR_DETL` `TAG_NO ORG00004, TBL_CODE 001, ITM_FINE 10, ITM_AMT 60000, LBR_RATE 100, LBR_AMT 1000, TOT_AMT 61000, WITH_STOCK Y`; `PR_DATA BILL_NO C2RT1`; `MAIN_STOCK` sign `-`; `AC_DATA` party Dr 61000 / Purchase Cr; `ROJ_MEL_DATA` 2 rows. Source `TR_KR_ISU.cs:3408, :3458` (pick fills counter and labour), `:5174, :5200, :5212` (save writes `TBL_CODE`, `LBR_AMT`, `WITH_STOCK Y`).

**Web actual (PRT/00003):** Alt+S without an original gives HTTP 400 `original purchase voucher is required for a tagged return` (`purchaseReturn.ts:165-166`); with Orig Book 041 / Voucher `00007` it saves. Making/g stays empty after the tag pick (`txn/purchase-return/page.tsx:340`), so `LBR_RATE` (`purchaseReturn.ts:487`) is only what is typed; `PR_DETL.WITH_STOCK` and `TBL_CODE` empty; `PR_DATA.BILL_NO = 00003` (voucher number, not the Ref No); `SL_BILL_NO 00007`. Page default Tax % 3 on this non-tax book (B101) and `0` typed after it gives `30` (U201) are still open.

**Needed:** allow a tagged return without an original; fill the original only when Purc Bill is used; fill Making/g from `BAR_DETL.LBR_RATE` on the pick; write `TBL_CODE`, `WITH_STOCK Y` and the Ref No. The amount difference (61000 vs 55960) is the tag fine rule of G200.

**Fix hint:** `purchaseReturn.ts` (validation at `:165`), the tag `onPick` of `txn/purchase-return/page.tsx`.

**Verify:** the scenario saves without an original; Making/g shows 100; `PR_DETL` `TBL_CODE 001`, `WITH_STOCK Y`, `LBR_AMT 1000`.

**Evidence:** desktop [`r2-pr-tag-desk.png`](../evidence/C2/r2-pr-tag-desk.png), [`r2-pr-row-desk.png`](../evidence/C2/r2-pr-row-desk.png), [`r2-pr-saved-desk.png`](../evidence/C2/r2-pr-saved-desk.png); web [`r2-pr-open-web.png`](../evidence/C2/r2-pr-open-web.png), [`r2-pr-tagpicked-web.png`](../evidence/C2/r2-pr-tagpicked-web.png), [`r2-pr-web-before-save-web.png`](../evidence/C2/r2-pr-web-before-save-web.png), [`r2-pr-web-saved-web.png`](../evidence/C2/r2-pr-web-saved-web.png).

**Edition check:** Purchase Rtn is in the Lite menu (SM_TYPE L); book `Purchase Return Gold` is the Lite book.

---

<a id="c2-15"></a>
### B219 (C2-15) Wh Sales: Employee 001 and Conv % 99.50 are not defaulted or saved

**Severity / owner:** Low. WP-T4F. Effort S.

**Scenario:** Desktop: Tran 1 > Wh Sales; date `01/12/2023`; Ac Code `000206` Enter; TagNo Enter; ItCode `999`; Pcs 1; GrWt 10; Touch 92; ItRate 6000; Esc, Esc; the settlement block already shows Employee 001 and Conv % 99.50; Save. Web: `/txn/wholesale-sale`, Party `100206`, `999`, Pcs 1, GrWt 10, Touch 92, ItRate 6000, Alt+S.

**Desktop expected (034/00001):** `RATE_CUT_DATA EMP_CODE 001, CONV_PRC 99.5`; `RATE_CUT_ISU.EMP_CODE 001`; `MAIN_STOCK.EMP_CODE 001`. Source: defaults `TR_WH_SALE.cs:12013-12020` (Conv % `99.50`; Employee `001`, blank when `MsEmpCodeMendetry = 'Y'`) and `:12146-12150` (the user's employee when `MsEmpAsUser = 'Y'`); save `:12973, :13027, :13154, :13325`.

**Web actual (WHS/00003):** no `EMP_CODE`, no `CONV_PRC`; both boxes empty on open (`lib/wholesaleVoucher.ts:338, :343`; writers `rateCut.ts:1204, :1260` take the form value). All money, stock and ledger columns are equal on both.

**Needed:** open with the same defaults and send them. **Why:** employee-wise reports and the fine-to-amount conversion.

**Fix hint:** `lib/wholesaleVoucher.ts` initial header; company settings for the employee default.

**Verify:** new Wh Sales shows Employee 001 and Conv % 99.50; after Save `EMP_CODE 001`, `CONV_PRC 99.5`.

**Evidence:** desktop [`r2-wh-esc2-desk.png`](../evidence/C2/r2-wh-esc2-desk.png), [`r2-wh-saved-desk.png`](../evidence/C2/r2-wh-saved-desk.png); web [`r2-wh2-before-save-web.png`](../evidence/C2/r2-wh2-before-save-web.png), [`r2-wh2-saved-web.png`](../evidence/C2/r2-wh2-saved-web.png).

**Edition check:** Wh Sales is a Lite menu item; the defaults have no software-type condition.

---

<a id="c2-16"></a>
### U237 (C2-16) Wh Sales header: Enter order, Date Enter, West % box

**Severity / owner:** Low-medium. WP-T4F. Effort S.

**Scenario:** open Wh Sales on both and press Enter from Vch No.

**Desktop expected:** Vch No, Vch Date, Item Type, West %, Ref No, Ac Code, TagNo of line 1. Enter on the date runs `SetDate` and `SendKeys {TAB}` (`TR_WH_SALE.cs:14426-14449`), so the order is the designer TabIndex (`:4696, :4669, :5091, :4976`); the header West % is copied into each new line (`:8372-8374, :10686-10689`).

**Web actual:** Voucher No Enter goes to Date; Enter on the native date input (`WholesaleVoucherForm.tsx:943-947`) does nothing (B121 does not cover this screen's own date box); no West % box in the header; Party Enter reaches TagNo (U221 fixed).

**Needed:** Enter on Date moves to Item Type; add West % after Item Type, lines inherit it; order Item Type, West %, Bill No, Party.

**Verify:** Vch No Enter x5, party Enter lands on `TagNo Issue line 1`; West % 1.5 gives West % 1.50 on a new line.

**Evidence:** web [`r2-wh-open-web.png`](../evidence/C2/r2-wh-open-web.png), [`r2-wh-party-web.png`](../evidence/C2/r2-wh-party-web.png); desktop [`r2-wh-esc2-desk.png`](../evidence/C2/r2-wh-esc2-desk.png), [`r2-wh-party-desk.png`](../evidence/C2/r2-wh-party-desk.png).

---

## Lite re-check of C2-01..08

| Finding | Plan row | Result on Lite desktop / web 74afeb57 (1b7f9b08 unchanged) |
|---|---|---|
| C2-01 L Type | B205 | still reproduces: `LBR_TYPE` N on web (041/00006), G on desktop (041/00005) |
| C2-02 URD account | G104 | web URD 043/00003: `AC_DATA` still PURCHASE, `ROJ_MEL_DATA` now OLDGOLD; desktop not re-run |
| C2-03 BILL_NO | B208 | still reproduces: desktop 5 rows with BILL_NO, web none |
| C2-04 Rtn ROJ_MEL row | none | no longer reproduces: 2 rows on both; cash-paid purchase not re-run |
| C2-05 header order | U219 | still reproduces |
| C2-06 grid and totals | U220 | still reproduces |
| C2-07 tag grid | G200 | still reproduces (detail in C2-12) |
| C2-08 Wh Party Enter | U221 | fixed (WP-T4F), confirmed |

## Rejected

- **C2-04** (Purchase Return writes one more `ROJ_MEL_DATA` row on the web): not reproducible on the Lite desktop, which writes the same 2 rows (`048/00002` against `PRT/00003`); the 1-row result came from the 2020 build. The cash-paid purchase half was not re-run and was never a plan row.
- **C2-13 as a separate row:** merged into G200 (tag fine follows from the desktop tag grid having no Touch cell).
