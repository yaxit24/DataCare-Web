# Win(2) desktop-vs-web comparison, batches 1 and 2: developer findings

Full detail behind the Win(2) plan rows on `main` (`orchestration/LITE-FINISH-PLAN.md`: B200-B208, U200-U221, G200, and the Win(2) notes on B128, B31, G104). Lab, 1-2 Dec 2026: desktop DataCareNext with mock data (Pro, then Lite; company 01, year 2023-24, DB `Next23`, location 00; a 2020 Pro build until 1 Dec 23:45; from 2 Dec the Lite edition of NextDm (Jul 2025) on a schema brought up to date by its own MS_UPDATE definitions) beside the web built from `main` 35e1b188 (company 01, year 2026-27, location 01, tenant `default`), driven by keyboard at 1366x768 by testers C5 (masters), C3 (cash/bank/contra/fine jv), C1 (sales), C2 (purchase/wh sales). Every row was re-checked against the Jun 2026 decompiled source (`unified/src/csharp/DataCareNext/*.cs`; D13: the source is the authority) and `main` 71d4c6ed; old-build and contamination findings are not defects (list at the end). **Reproduce** with any web install from `main` plus the desktop source: desktop expectations cite source `file:line`; web lines are `main` 71d4c6ed (a moved 35e1b188 line cited by the plan is given too). Desktop screenshots stay on the Win(2) laptop under `evidence/<lane>/` (lane = tester ID) and are named only. Never findings: book codes (desktop `001`/`005`/`010`/`017`/`041`/`043` vs web `RCT`/`BKR`/`BKP`/`CON`/`041`/`043`), account codes (`000201`, `00001` cash, `00075` bank vs `100201`, `CASH`, `BANK`), year, LC_CODE, MAIN_USER, VCH_TIME. Web SQL: `SELECT ... FROM "AC_DATA" WHERE tenant_id='default' AND "CO_CODE"='01' AND "CO_BOOK"='041' AND "VCH_NO"='00005'`; desktop SQL Server without quotes/tenant.

## Index

| ID | Menu | Title | Severity | Owner WP |
|---|---|---|---|---|
| B200 | Masters (Group, Item, AutoItem, Daily Rate) | NULL saved where desktop tables have defaults (systemic) | Low | WP-M1 (follow-up) |
| B201 | Master > Item | New item saved with blank Unit Name | Low-medium | WP-M1 (follow-up) |
| B202 | Master > Address | Email saved in upper case | Low | WP-M1 (follow-up) |
| B203 | Tran > Sales | Unknown party code on Enter: no message, no help | Medium | WP-X2 (follow-up) |
| B204 | Bank Received / Bank Payment | Bank Name and Chq Ac Name not saved in BANK mode | Medium | WP-V1F |
| B205 | Tran > Purchase | Labour ignores L Type, always on Net weight | High | WP-T1 |
| B206 | Tran > Purchase | TAX_DATA.NET_AMT stored after the discount | High | WP-T1 |
| B207 | Tran > Purchase | Discount: AC_DATA purchase leg net of discount, no discount legs (confirm on 2026 desktop) | High if confirmed | WP-T1 |
| B208 | Tran > Purchase | Header AC_DATA rows have no BILL_NO | Low-medium | WP-T1 |
| U200 | Master > Item | Pr Code list open on page load | Low | WP-X2 (follow-up) |
| U201 | Masters, Sales party | Focused value not selected; typing appends | Medium | WP-X2 (follow-up) |
| U202 | Cash/Bank (4 menus) | Book balance label missing | Low-medium | WP-V1 (follow-up) |
| U203 | Cash Received | Enter order differs | Medium | WP-V1 (follow-up) |
| U204 | Cash/Bank | No Time and Day boxes | Low | WP-V1 (follow-up) |
| U205 | Master > Item | Form taller than 1366x768; Trade Type clipped | Low | WP-M1 (follow-up) |
| U206 | Daily Rate | Grid shows raw numbers, blanks for zero | Low | WP-M1 (follow-up) |
| U207 | Party Opening | Balance summary table differs | Low | WP-M1 (follow-up) |
| U208 | Master > Party | Form taller than 1366x768; action bar below fold | Low | WP-M1 (follow-up) |
| U209 | Tran > Sales | Item row Enter order and columns differ | Medium | WP-T3 |
| U210 | Tran > Sales | Card/cheque account: no help after the amount | Medium | WP-T3 |
| U211 | Cash/Bank | Remark not upper-cased, apostrophe kept | Low | WP-V1F |
| U212 | Contra | Grid cannot be reached with Enter | Medium | WP-V2F |
| U213 | Cash/Bank | Delete texts differ, no success message | Low | WP-V1F |
| U214 | Cash/Bank, Contra, Fine Jv | `<` / `>` buttons missing | Low | WP-V1F, WP-V2F |
| U215 | Cash/Bank | Enter on zero Amount moves on | Low | WP-V1F |
| U216 | Fine Jv | No Time and Day boxes | Low | WP-V2F |
| U217 | Contra | Red `Dr must equal Cr` on empty form | Low | WP-V2F |
| U218 | Cash/Bank | After an update the voucher stays loaded | Low | WP-V1F |
| U219 | Tran > Purchase | Enter after Supplier walks extra boxes | Medium | WP-T1 |
| U220 | Tran > Purchase | Oth Wt / L Type missing, no live totals panel | Medium | WP-T1 |
| U221 | Tran > Wh Sales | Enter on Party lands on a dead-end Party Name | Medium | WP-T4 (follow-up) |
| G200 | Tran > Purchase | No tag grid on plain Purchase | (gap) M effort | WP-T1 |
| B128 | Tran > Sales | Still reproduces: TAX_DATA after discount, IT_TAX_AMT not spread | High | WP-T3, WP-R3 |
| B31 | Daily Rate | Still reproduces: Enter on Gold Rate stays | (bug) S | WP-M1 |
| G104 | Company setup / Sales | Note: URD book slot 1 must be the old-gold purchase account | High | WP-T3 |

---

## B200 — Masters save NULL where the desktop tables write defaults (systemic)

**Severity / owner:** Low (no web reader today; desktop-side filters such as `BULK_SALE <> 'N'` would drop NULL rows after a data transfer). WP-M1 (follow-up). Effort S-M.

**Where:** Master > Group (`/masters/groups`, `MS_GROUP.cs`), Master > Item (`/masters/items`, `MS_ITEM.cs`), Master > AutoItem (`/masters/auto-item`, `MS_AUTO_ITEM.cs`), Other > Daily Rate (`/txn/daily-rate`, `MS_RATE.cs`); also seed rows.

**Scenario:** (a) Group: new code `C5G`, name `C5 TEST GROUP`, Item Type Silver, trade type `SL`, Gr Rate Touch 91.6, Purc Touch 90, Melting 3, West 2, Sales Ac / Purchase Ac (desktop 00004/00009, web SLVSALE/SLVPURC), Hsn 7113, Rate Tax 3, Rate Display unchecked, Enter to Save. (b) Item: Pr Code `OR`, Gr Code `C5G`, Enter through to Save (item `ORC5G`). (c) AutoItem: Group help, type `C5` Enter, set row `OD ORDER GOLD` to Y (Up, `y`, Enter), Save (item `ODC5G`). (d) Daily Rate: Gold 76543, Silver 92345, Save.

**Desktop (expected):** the save builds a bare DataRow (`MS_GROUP.cs:1825-1900`, `MS_ITEM.cs:3225-3263`, `MS_RATE.cs:1867-1947`); SQL Server fills the rest from `sys.default_constraints`. GROUP_MAST C5G: GR_RATE, AVG_FINE/NWT/TOUCH, DAY_CL_PCS/WT, DAY_OP_PCS/WT, OP_FINE, OP_TOUCH = 0, DATA_TRFR 'N'. ITEM_MAST ORC5G: AVG_FINE/NWT/RATE/TOUCH, IT_TOUCH, IT_WEST, MIN_STK, OP_FINE, OP_TOUCH, OTHER_RATE = 0, BULK_SALE 'Y' (`MS_UPDATE.cs:17092` `NOT NULL DEFAULT 'Y'`), DATA_TRFR 'N'; AutoItem ODC5G also CON_PRC, DISC_PRC, ITEM_RATE, LBR_PRC, IT_LBR_RATE, OTH_RATE, IT_BAG_WT = 0, OTH_RATE_TYPE 'W'. RATE_MAST.CASH_AMT 0 on all six rows. Readers: `BULK_SALE <> 'N'` in `TR_SALE.cs:12791`, `TR_SALE_RTN.cs:8416`, `TR_SALE_LBR.cs:7662`, `TR_TAG_SPLIT.cs:8732`.

**Web (actual):** the same columns are NULL. Prisma (`web/packages/db/prisma/schema.prisma`: GROUP_MAST :2670, ITEM_MAST :2922, RATE_MAST :5345; e.g. `DATA_TRFR String? @db.VarChar(1)`) has no `@default`; writers leave them unset: `masters/groupMaster.ts` (insert ~:255-265), `itemMaster.ts` (near `HIDDEN_DEFAULTS`), `autoItem.ts:197-219`, `dailyRate.ts`. Comment `itemMaster.ts:32-34` ("desktop writes NULL") is wrong. Seed rows too (items RD, OT: BULK_SALE NULL; groups: DATA_TRFR, OP_FINE NULL).

**Needed:** every column the form does not set gets the desktop default (numeric 0; DATA_TRFR 'N', BULK_SALE 'Y', OTH_RATE_TYPE 'W'); rows differ from the desktop only in MAIN_USER and codes. **Why:** NULL rows vanish from `<> 'N'` filters after a transfer; sums without COALESCE show blanks.

**Fix hint:** once, in a migration adding the desktop defaults (from `sys.default_constraints` / `MS_UPDATE.cs` DDL) plus a NULL backfill; also check OP_DATA, OP_DETL, EMP_MAST, AC_MAST, TAX_MAST; fix the comment.

**Verify:** save a group, item, AutoItem batch and Daily Rate on the web: `SELECT "GR_RATE","OP_FINE","DATA_TRFR" FROM "GROUP_MAST" WHERE tenant_id='default' AND "GR_CODE"='C5G'` = 0,0,'N'; `SELECT "BULK_SALE","MIN_STK","OTH_RATE_TYPE" FROM "ITEM_MAST" WHERE ... "IT_CODE" IN ('ORC5G','ODC5G')` = 'Y',0,'W'; `"RATE_MAST"."CASH_AMT"` = 0; `count(*) WHERE "BULK_SALE" IS NULL` = 0.

**Evidence:** C5-04 (Group), C5-07 (Item), C5-17 (AutoItem), C5-20 (Daily Rate); `lanes/C5/rowcmp.ps1` output both sides; screenshots [`group-save-msg-desk.png`](../evidence/C5/group-save-msg-desk.png), [`group-saved-web.png`](../evidence/C5/group-saved-web.png), [`autoitem-save-msg-desk.png`](../evidence/C5/autoitem-save-msg-desk.png), [`autoitem-after-save-web.png`](../evidence/C5/autoitem-after-save-web.png), [`dr-after-save-desk.png`](../evidence/C5/dr-after-save-desk.png), [`dr-after-save-web.png`](../evidence/C5/dr-after-save-web.png).

**Related rows:** B19 (comment only), B201.

## B201 — Item: a new item is saved with a blank Unit Name

**Severity / owner:** Low-medium (the unit drives rate-per and prints). WP-M1 (follow-up).

**Where:** Master > Item, `/masters/items`, `MS_ITEM.cs`.

**Scenario:** open Item on both apps, Pr Code `OR` Enter, Gr Code `C5G` Enter, do not touch Unit Name, Enter through to Save.

**Desktop (expected):** Unit Name shows `GMS` on open, after CLEAR_DATA and after save: `AddCboItem` fills the combo with the distinct UNIT_NAME of the company's items (`MS_ITEM.cs:3631-3650`, `cboUnit.SelectedIndex = 0` at :3647) and CLEAR_DATA sets `cboUnit.SelectedIndex = 0` (`:2861`). No software-type condition. Saved `ITEM_MAST.UNIT_NAME = 'GMS'`.

**Web (actual):** `blankFields()` sets `unit: ''` (`web/apps/web/app/(app)/masters/items/page.tsx:140`) although the page loads `combos.units` (`itemMaster.ts listItems`); the box is blank after load, after a group pick and after Cancel, and the item is saved with UNIT_NAME `''`. AutoItem hard-codes 'GMS', so only the Item screen is wrong.

**Needed:** Unit Name starts with the first value of the loaded unit list (blank only when the company has no unit) on open, after Cancel and after Save. **Why:** items without a unit print without unit and break rate-per logic in sale/purchase item picks.

**Fix hint:** `items/page.tsx` `blankFields()` / clear path: seed `unit` from `combos.units[0]` once the combos are loaded.

**Verify:** open Item: Unit Name shows `GMS`; save a new item without touching it; `SELECT "UNIT_NAME" FROM "ITEM_MAST" WHERE tenant_id='default' AND "CO_CODE"='01' AND "IT_CODE"='<new>'` returns `GMS` (desktop `SELECT UNIT_NAME FROM ITEM_MAST WHERE IT_CODE='ORC5G'` = GMS).

**Evidence:** C5-06; [`item-open-desk.png`](../evidence/C5/item-open-desk.png), [`item-s2-gr-picked-desk.png`](../evidence/C5/item-s2-gr-picked-desk.png) (GMS), `lanes/C5/item1.mjs` dump `item-unit=` (empty).

**Related rows:** B200, U200, U205.

## B202 — Address: Email is saved in upper case

**Severity / owner:** Low. WP-M1 (follow-up).

**Where:** Master > Address, `/masters/addresses`, `MS_ADD_MAST.cs`.

**Scenario:** new address, name `c5 addr one`, Enter to Email, type `c5@example.com` (or `Abc@Mail.com`), Enter through, Save.

**Desktop (expected):** `MS_ADD_MAST.cs:2790` `tEmail.CharacterCasing = (CharacterCasing)2` (Lower), same as Party `MS_ACCT.cs:5050`. Box and `ADD_MAST.AC_EMAIL` read `c5@example.com` (`abc@mail.com`).

**Web (actual):** the email field (`addresses/page.tsx:98`) uses the shared handler `typed = (value) => value.toUpperCase().replace(/'/g, '')` (`:128`), so the box and ADD_MAST read `C5@EXAMPLE.COM`. The web Party page already keeps email lower case.

**Needed:** Address Email lower-cased as typed (other boxes keep the upper-case rule). **Why:** e-mail addresses printed/exported in upper case look wrong and differ from Party data.

**Fix hint:** in `addresses/page.tsx` give the `email` key its own transform (`toLowerCase`) instead of `typed()`; check the API does not upper-case it.

**Verify:** type `Abc@Mail.com`; box shows `abc@mail.com`; `SELECT "AC_EMAIL" FROM "ADD_MAST" WHERE tenant_id='default' AND "AC_NAME"='C5 ADDR ONE'` returns `abc@mail.com` (case-sensitive compare).

**Evidence:** C5-16; [`address-filled-desk.png`](../evidence/C5/address-filled-desk.png), [`address-filled-web.png`](../evidence/C5/address-filled-web.png); rowcmp output.

**Related rows:** U111 (Address action bar, done).

## B203 — Sales party: an unknown code on Enter gives no message and no help

**Severity / owner:** Medium. WP-X2 (follow-up).

**Where:** Tran 1 > Sales, `/txn/sales`, `TR_SALE.cs` `tAcCode_KeyDown`.

**Scenario:** web: focus Party, select all, type `99999` (or `ZZZ`), Enter. Desktop: Enter x3 to Party Code, type `99999`, Enter.

**Desktop (expected):** `tAcCode_KeyDown` (`TR_SALE.cs:17340-17848`): `Select * From AC_MAST WHERE ... AC_CODE = '<typed>'` (:17699); 0 rows -> account help query (`:17703-17713`: name, code, group, area, address, city, mobile, `ORDER BY A.AC_NAME`, `AC_GR <> '15'` unless soft type S) and `MS_HELP.ShowDialog()` (`:17732`); a pick fills code and name, box re-selected (`SelectAll` :17337, :17415). Valid code: name filled, focus to Tag No.

**Web (actual):** Party `LookupPicker` (`sales/page.tsx:876-890`, state `:287`, `resolveTypedCode`): with no matching rows the list stays closed (`LookupPicker.tsx:197-215`; `data-lookup-open` needs `rows.length > 0`); no banner, the invalid code stays. F1 on an empty box opens a list of all accounts.

**Needed:** Enter on an unknown code opens the party help (pick or Esc); cursor stays with text selected. **Why:** the typo goes unnoticed; the bill is refused later or saved against the wrong party.

**Fix hint:** `LookupPicker` resolve-on-Enter: no exact and no partial match -> open the unfiltered help (as F1).

**Verify:** Party `ZZZ` Enter: the account help opens; pick C1 RAMESH: code `100203` and name fill; `100203` Enter on a fresh bill: name fills and focus moves to the item row.

**Evidence:** C1-04; [`probe-unknown-party-web.png`](../evidence/C1/probe-unknown-party-web.png), [`probe-party-f1-web.png`](../evidence/C1/probe-party-f1-web.png), [`s1-party-entered-desk.png`](../evidence/C1/s1-party-entered-desk.png).

**Related rows:** B127 (blank Enter), U201 (select on focus).

## B204 — Bank Received/Payment: Bank Name and Chq Ac Name are not saved in BANK mode

**Severity / owner:** Medium (cheque/bank register and cheque payee lost). WP-V1F.

**Where:** Tran 1 > Bank Received (`/txn/receipt?mode=BANK`), Bank Payment (`/txn/payment?mode=BANK`); `TR_CASH.cs`.

**Scenario:** Bank Received: date Enter, AcCode `000201`/`100201` Enter, It Desc `c3 br one`, Bank Name `HDFC`, Chq Ac Name `c3 ramesh`, Chq No blank, Amount 2000, Save. Bank Payment: `000202`/`100202`, `c3 bp one`, Bank Name blank, Chq Ac Name as filled, Amount 900, Kasar 20, Save.

**Desktop (expected):** BANK PAY / BANK REC books always show both boxes (`TR_CASH.cs:2629-2642`, `tChqPrintName`/`tbankName` Visible; BANK PAY also `btnChqPrint`); on BANK PAY picking the party fills the payee (`:2297-2300` `tChqPrintName.Text = mSG[mSG.Row, 2]`); `:3699-3750` write grid cells 11/12, saved `CHQ_PRINT_NAME = mSG[i,11]`, `BANK_NAME = mSG[i,12]` (`:3046-3047`). Rows: 005/00001 `C3 RAMESH` / `HDFC`; 010/00001 `C3 SURESH` / ''.

**Web (actual):** boxes only for `mode === 'cheque' && !multi` (`PaymentForm.tsx:451`); payload sends them only in cheque mode (`:318-324`; 35e1b188 `:319-323`). BKR/BKP 00001: both ''. Everything else (CASH_DATA, 4 AC_DATA legs, ROJ_MEL) matches.

**Needed:** on bank books (any mode, single voucher) show and save Bank Name and Chq Ac Name; on Bank Payment prefill the payee with the party name. **Why:** cheque print and bank register lose payee and bank.

**Fix hint:** `PaymentForm.tsx`: condition on the bank book (MAIN_BOOK BANK REC/PAY), not `mode === 'cheque'`; `cashBank.ts` already accepts the fields; apply U211 casing.

**Verify:** Bank Payment to C3 SURESH, 900, BANK mode: `SELECT "CHQ_PRINT_NAME","BANK_NAME" FROM "CASH_DATA" WHERE tenant_id='default' AND "CO_BOOK"='BKP' AND "VCH_NO"='<n>'` returns `C3 SURESH` and the typed bank; Bank Received with `HDFC` stores `HDFC`.

**Evidence:** C3-07; [`bankrec-after-chqname-desk.png`](../evidence/C3/bankrec-after-chqname-desk.png), [`bankpay-esc-desk.png`](../evidence/C3/bankpay-esc-desk.png) (Chq Ac Name `C3 SURESH`), [`bankrec1-filled-web.png`](../evidence/C3/bankrec1-filled-web.png), [`bankpay1-filled-web.png`](../evidence/C3/bankpay1-filled-web.png); SQL `SELECT CHQ_PRINT_NAME,BANK_NAME FROM CASH_DATA WHERE CO_BOOK IN ('005','010')` vs web `"CO_BOOK" IN ('BKR','BKP')`.

**Related rows:** U117 (Chq No / clearing date / charges in BANK mode), B118 (stale payee), U211.

## B205 — Purchase labour ignores the line's L Type and always charges on Net weight

**Severity / owner:** High (labour, taxable value, tax, bill total and ledger wrong). WP-T1. Effort S-M.

**Where:** Tran 1 > Purchase, `/txn/purchase`, book `041 Gold Purchase Tax` (BOOK_TYPE T); `TR_PURC.cs`.

**Scenario:** supplier `C2 MEHTA` (desktop `000206`, web `100206`), one line: item `999`, Pcs 2, Gr Wt 12.345, Oth Wt 0.345, Net Wt 12.000, Touch 91.6, Rate 6012.5, L Type default, Lbr Rate 123.45, tax 3 %, no payment. Desktop keys: `999 Enter, Enter, 2 Enter, 12.345 Enter, Enter (stone grid), 0.345 Enter, Enter, 91.6 Enter, Enter, Enter, 6012.5 Enter, Enter, Enter (LType G), 123.45 Enter`, Save. Web: Item 999, Pcs 2, Gross 12.345, Net Wt 12, Touch 91.6, Rate 6012.5, Making/g 123.45, Alt+S. `CO_SET.LBR_TYPE` = 'G' on both.

**Desktop (expected):** a new row gets `mSG_PR[row,33] = DC_Main.MsLbrType` (`TR_PURC.cs:6506`) = CO_SET.LBR_TYPE (`MS_OPNCOMP.cs:664`, blank -> "G" `:733-735`). Labour (`TR_PURC.cs:7449-7463`; cols 9 Pcs, 12 GrWt, 18 NetWt, 20 GhtWt, 34 LRate, 35 LAmt): `P` = Round(Pcs x LRate, 0); `N` = Round((NetWt + GhtWt) x LRate, 0); `K` = same / 1000; default G = Round(GrWt x LRate, 0). 12.345 x 123.45 = 1524.05 -> **1,524**. Desktop 041/00004: PR_DETL LBR_TYPE `G`, LBR_AMT 1524, ITM_AMT 66089, TOT_AMT = NET_AMT 67613, ITM_OTH_WT 0.345; PR_DATA TAX_AMT 2028.39, TOT_AMT 69641.

**Web (actual):** Making/g = `per_gram`, mapped to 'N' by `desktopLabourTypeFor` (`api/src/modules/shared/labourDesktop.ts:199-200`, used at `purchase/purchase.ts:831`): 12 x 123.45 -> 1,481. Web 041/00005: LBR_TYPE `N`, LBR_AMT 1481.00, TOT_AMT 67570; PR_DATA TAX_AMT 2027.10, TOT_AMT 69597. No L Type cell.

**Needed:** line L Type defaults to CO_SET.LBR_TYPE (blank = G), editable (U220); labour per the formulas above (N = NetWt + GhtWt, not Oth Wt), rounded to the rupee. **Why:** purchase cost, GST taxable value and supplier balance wrong whenever labour is on gross.

**Fix hint:** `labourDesktop.ts` / `purchase.ts:831`: a per-gram rate must not force 'N'; default to the company type, honour an explicit line type; shared calc applies G/N/K/P.

**Verify:** the scenario above: `SELECT "LBR_TYPE","LBR_AMT","TOT_AMT" FROM "PR_DETL" WHERE ... "CO_BOOK"='041' AND "VCH_NO"='<n>'` = 'G', 1524, 67613; `SELECT "TAX_AMT","TOT_AMT" FROM "PR_DATA" ...` = 2028.39, 69641.

**Evidence:** C2-01; [`56-p5-ready-desk.png`](../evidence/C2/56-p5-ready-desk.png), [`61-p2-loaded-desk.png`](../evidence/C2/61-p2-loaded-desk.png) (Oth 0.345, LRate 123.45, LAmt 1524.00), [`p7-filled-web.png`](../evidence/C2/p7-filled-web.png), [`p7-saved-web.png`](../evidence/C2/p7-saved-web.png); SQL `lanes\C2\dumpd.ps1 041 00004`, `node lanes\C2\dumpw.cjs 041 00005 PR_DATA,PR_DETL`.

**Related rows:** U220, U209 (sales twin of the L Type cell).

## B206 — Purchase with a bill discount: TAX_DATA.NET_AMT is stored after the discount

**Severity / owner:** High (GST returns / GSTR-2 base). WP-T1. Purchase twin of B128.

**Where:** Tran 1 > Purchase, book 041; Purchase Return; `Ac_Tax.cs` `Purc_GST`.

**Scenario:** book 041, supplier C2 MEHTA, `999`, 100 g, touch 92, rate 6000, labour 100/g, tax 3 %, Discount 1000, Cash 200000, Kasar 20.

**Desktop (expected):** `Purc_GST` (`Ac_Tax.cs:111-132`) inserts per tax component `SELECT ... A.NET_AMT, A.TAX_AMT/2, A.DISC_AMT, A.TOT_AMT-(A.OTH_AMT+A.OTH_TAX_AMT+A.HM_AMT+A.HM_TAX_AMT) ... FROM PR_DATA AS A` (`:122`), i.e. the pre-discount header NET_AMT beside DISC_AMT. 041/00002: TAX_DATA SGST/CGST rows NET_AMT 562000, DISC_AMT 1000, TAX_AMT 8415, TOT_AMT 577830; PR_DATA NET_AMT 562000, DISC 1000, TAX 16830.

**Web (actual):** `purchasePosting.ts:299` `taxable = roundBillTotal(NET_AMT - DISC_AMT)` and `:424` writes `NET_AMT: taxable`. Web 041/00002 TAX_DATA NET_AMT 561000 (after a later rate edit 570200 for PR_DATA 571200), DISC_AMT 1000. `purchaseReturn.ts:570` writes `NET_AMT: totals.taxable` (same pattern).

**Needed:** TAX_DATA.NET_AMT = PR_DATA.NET_AMT (before discount), DISC_AMT beside it, TAX_AMT = header tax / components. Same for Purchase Return. **Why:** GST reports compute NET_AMT - DISC_AMT and take the discount off twice.

**Fix hint:** `purchasePosting.ts` TAX_DATA builder (:418-428) and `purchaseReturn.ts:565-574`: write the header NET_AMT, not `taxable`. Keep the ledger base unchanged (see B207).

**Verify:** discount bill above: `SELECT "SR_NO","NET_AMT","DISC_AMT","TAX_AMT" FROM "TAX_DATA" WHERE ... "CO_BOOK"='041' AND "VCH_NO"='<n>'` = (1, 562000, 1000, 8415) and (2, 562000, 1000, 8415).

**Evidence:** C2-09; `lanes\C2\dumpd.ps1 041 00002 PR_DATA,TAX_DATA`, `node lanes\C2\dumpw.cjs 041 00002 PR_DATA,TAX_DATA`; [`43-p2-ready-desk.png`](../evidence/C2/43-p2-ready-desk.png), [`p2-saved-web.png`](../evidence/C2/p2-saved-web.png).

**Related rows:** B128, B207, B116.

## B207 — (verify on the 2026 desktop) Purchase bill discount: AC_DATA debits Purchase net of discount and writes no discount legs

**Severity / owner:** High if confirmed. WP-T1. Found by the C2 verifier from source; the 2020 desktop build lacked these rows too.

**Where:** Tran 1 > Purchase with Disc Amt; `Ac_Ledr.cs` `Purc_Ledr`.

**Scenario:** the B206 voucher (Discount 1000). Compare AC_DATA and ROJ_MEL_DATA of the same voucher.

**Desktop (expected, source):** AC_DATA insert order is `AC_CODE, LD_CODE, CR_AMT, DR_AMT`. Key 01 party Cr `TOT_AMT+DISC_AMT` with BILL_NO (`Ac_Ledr.cs:377`); key 09 slot-1 purchase account Dr `A.NET_AMT` (`:414`, `MsPurcWithLbr = 'Y'`; else 10/11 split labour `:419-421`); tax key 12 (`:426/:431`); key 27 party Dr `DISC_AMT`, key 28 slot-5 discount account Cr `DISC_AMT` (`:462-464`, `B.SR_NO = 5`). Example: party Cr 577830 + 1000, Purchase Dr 562000 (571200 after the rate edit), discount 1000/1000.

**Web (actual):** `purchasePosting.ts:52-66` debits Purchase with `totals.taxable` (570200 for net 571200), no discount pair; the web's own ROJ_MEL_DATA shows Purchase 571200 and DISCOUNT Cr 1000, so web ledger and day book disagree.

**Needed:** Purchase Dr = PR_DATA.NET_AMT, party Cr = TOT + DISC, keys 27/28 present, ledger = day book; confirm first on the Jun 2026 desktop (041 discount bill, read AC_DATA). **Why:** purchase and discount accounts misstated.

**Fix hint:** `purchasePosting.ts` ledger builder: purchase base NET_AMT; discount legs from BOOK_DETL slot 5; party leg total + discount.

**Verify:** purchase with discount 1000: `SELECT "LEDR_KEY","AC_CODE","DR_AMT","CR_AMT" FROM "AC_DATA" WHERE ... "CO_BOOK"='041' AND "VCH_NO"='<n>' ORDER BY "LEDR_KEY"`: Purchase Dr = NET_AMT, party Dr 1000 and discount account Cr 1000 present; sum per account equals ROJ_MEL_DATA.

**Evidence:** C2 verifier note (from source), web 041/00002 AC_DATA vs ROJ_MEL_DATA; desktop 2020 build not usable (lacked rows).

**Related rows:** B206, B208, B128.

## B208 — Purchase: header-level AC_DATA rows have no BILL_NO

**Severity / owner:** Low-medium (supplier ledger and outstanding by bill lose the reference). WP-T1.

**Where:** Tran 1 > Purchase; `Ac_Ledr.cs` `Purc_Ledr`.

**Scenario:** purchase 041, supplier C2 MEHTA, Ref/Bill No `C2B1`, one line `999` 100 g, touch 92, rate 6000, labour 100/g; save on both.

**Desktop (expected):** header rows select `A.BILL_NO`: party key 01 (`Ac_Ledr.cs:377`), purchase 09 (`:414`), tax 12 (`:426/:431`), cash 22/23, kasar 24/25, round-off 26, discount 27/28 (`:452-464`). Per-line rows (keys 05/08 per item group `:395, :410`, fine rows 29-33 `:466-470`) write `''` on both apps (verifier: not a difference). Desktop 041/00001 header rows: BILL_NO `C2B1`.

**Web (actual):** web 041/00001-00005: AC_DATA.BILL_NO `''` on every row; `PR_DATA.BILL_NO = 'C2B1'` is right.

**Needed:** BILL_NO = PR_DATA.BILL_NO on party, purchase, tax, cash, kasar, round-off, discount, cheque/card rows; per-line rows stay ''. **Why:** ledger and bill-wise outstanding show no supplier bill.

**Fix hint:** `purchasePosting.ts` header leg builder: add `BILL_NO` to the shared `base` of header legs only.

**Verify:** bill `X1`: `SELECT "LEDR_KEY","BILL_NO" FROM "AC_DATA" WHERE ... "CO_BOOK"='041' AND "VCH_NO"='<n>'` returns `X1` on party, purchase and tax rows and '' on per-line rows.

**Evidence:** C2-03; `lanes\C2\dumpd.ps1 041 00001 AC_DATA`, `node lanes\C2\dumpw.cjs 041 00001 AC_DATA`.

**Related rows:** B207, B24.

## U200 — Item opens with the Pr Code list already dropped down

**Severity / owner:** Low. WP-X2 (follow-up).

**Where:** Master > Item, `/masters/items`, `MS_ITEM.cs`.

**Scenario:** open Master > Item from the sidebar; type nothing.

**Desktop (expected):** cursor in Pr Code, form clean; help opens only on Enter with an unknown/blank code (`tPrCode_KeyDown`, `MS_ITEM.cs:3081-3116`: `SELECT PR_NAME ... FROM PRODUCT_MAST ... ORDER BY PR_NAME`, `MS_HELP.ShowDialog()`) or F1.

**Web (actual):** a list (DM, EM, FN, HM, OG, OS, OD, OR ...) is open over Gr Code, Item Code, Item Name and Safe Name at load: `LookupPicker` defaults `openOnFocus = true` (`components/LookupPicker.tsx:38`) and searches on focus (`:235-238`), and the initial focus is in Pr Code.

**Needed:** no list on the initial focus; the list opens on F1, on typing, or on Enter with a blank/unknown code. **Why:** the form looks covered and the first Enter may pick a row.

**Fix hint:** `LookupPicker`: do not open on the programmatic initial focus (or pass `openOnFocus={false}` on master forms); keep F1/typing.

**Verify:** open Master > Item: no list visible; F1 or a letter opens it.

**Evidence:** C5-02; [`item-open-web.png`](../evidence/C5/item-open-web.png) (list open), [`item-open-desk.png`](../evidence/C5/item-open-desk.png).

**Related rows:** U125/X06, B203.

## U201 — A focused value is not selected, so typing appends

**Severity / owner:** Medium. WP-X2 (follow-up).

**Where:** every master and voucher code box; seen on Master > Product (`/masters/products`, `MS_PRODUCT.cs`) and Sales Party (`/txn/sales`).

**Scenario:** Product: create Z5 `C5 TESTS PROD`, Cancel, double-click Z5 in the list (cursor to Name), press `x`. Sales: open `/txn/sales`, focus Party (shows WALKIN), type `100203`, Enter.

**Desktop (expected):** WinForms TextBox select-all on focus; Product Name becomes `X`. Sales party box selected (`TR_SALE.cs:17337, :17415` `tAcCode.SelectAll()`), typing replaces `00045`, Enter fills C1 RAMESH and goes to Tag No.

**Web (actual):** Product Name `C5 TESTS PRODX` (second record `ONE CHARX`; Item `ORNAMENTS C5GX`); Sales Party becomes `WALKIN100203`, Enter does nothing. Works only after Ctrl+A.

**Needed:** text inputs and pickers select their whole value when they receive focus (click, Enter-advance, Tab, programmatic focus after open). **Why:** a desktop-trained operator overwrites by typing; on the web values get corrupted silently.

**Fix hint:** a shared `onFocus={e => e.currentTarget.select()}` in the input/LookupPicker primitives and the form Enter-advance helper.

**Verify:** open a product, type one character: name = that character; Sales Party type `100203` Enter: name `C1 RAMESH`, focus in the item row.

**Evidence:** C5-03 ([`product-opened-Z5-typed-desk.png`](../evidence/C5/product-opened-Z5-typed-desk.png), `product-opened-Z5-web.png`), C1-04 ([`s1-party-typed-web.png`](../evidence/C1/s1-party-typed-web.png)).

**Related rows:** B203.

## U202 — Cash/Bank: the book balance label is missing

**Severity / owner:** Low-medium (cash in hand at a glance). WP-V1 (follow-up).

**Where:** Cash Received, Cash Payment, Bank Received, Bank Payment (`/txn/receipt`, `/txn/payment`, `?mode=BANK`); `TR_CASH.cs` `LBookAmt`.

**Scenario:** empty cash book: Cash Received from C3 RAMESH 1,000.00, Save; then Cash Payment to C3 SURESH 400.00, Save.

**Desktop (expected):** CLEAR_DATA (`TR_CASH.cs:2605-2740`, runs on open and after each save) reads BOOK_DETL `SR_NO = 1` of the book, sums `CR_AMT-DR_AMT` in AC_DATA up to now, then (`:2715-2727`): > 0 `"<0.00> : Cr Balance"` red; < 0 `"<abs 0.00> : Dr Balance"` blue; zero `": Balance"`. Seen: `: Balance` before any voucher, `1000.00 : Dr Balance` after the receipt, Cash Payment `89060.00 : Dr Balance` then `88660.00` after paying 400. The party label `LOpAmt` (`: Amt`) is separate (U10).

**Web (actual):** `PaymentForm.tsx:395` renders only `<PartyBalance acCode={partyAc} />` in single mode; no book balance anywhere.

**Needed:** header label top right on all four menus: `1,000.00 : Dr Balance` / `: Cr Balance` / `: Balance`, refreshed on open, book change and after every save/update/delete. **Why:** the operator checks cash/bank in hand before paying.

**Fix hint:** `PaymentForm.tsx`: fetch the balance of BOOK_DETL slot 1 of the selected book (existing `GET /party/:acCode/balance?asOf=`) and format as above.

**Verify:** empty cash book, Cash Received 1,000.00: label `1,000.00 : Dr Balance`; Cash Payment 400.00: `600.00 : Dr Balance`.

**Evidence:** C3-01; [`cashrec-open-desk.png`](../evidence/C3/cashrec-open-desk.png) (`: Balance`), [`cashrec-save1-desk.png`](../evidence/C3/cashrec-save1-desk.png) (`1000.00 : Dr Balance`), [`cashrec-after-save-web.png`](../evidence/C3/cashrec-after-save-web.png).

**Related rows:** U10, U204.

## U203 — Cash Received: Enter order differs from the desktop

**Severity / owner:** Medium (operator types the amount into the remark). WP-V1 (follow-up). Effort S-M.

**Where:** Cash Received (and Payment/Bank), single and multi-line; `TR_CASH.cs`; web `PaymentForm.tsx`, `CashBankGrid.tsx`.

**Scenario:** keyboard only, log focus after each Enter: Vch No Enter, date Enter, `000201`/`100201` Enter, remark Enter, `1000` Enter, kasar Enter, then Esc.

**Desktop (expected):** Vch No -> Vch Date -> grid AcCode; party Enter fills the name and jumps to the It Desc box under the grid (`tItDesc_KeyDown`, `TR_CASH.cs:3757-3797`) -> Amount -> Kasar -> (last row) new row AcCode (`TEXT_ENTRY_KeyDown`, `:2073-2340`). Ac Name is never a stop. Employee only after Esc (`TR_CASH_KeyDown`, `:3229-3248`). Remark is the box under the grid for the active row.

**Web (actual):** single-line: Voucher No -> Date -> **Employee** -> Party -> **Party Name** -> Amount -> **Narration** -> **PAN** (web-only, over cash limit) -> Kasar -> print-copy select. Multi-line: Party -> **Name** -> Amount -> Kasar -> **Remark** -> next Party.

**Needed:** single: Party -> Remark -> Amount -> Kasar -> (Esc) Employee; grid: AcCode -> Remark -> Amount -> Kasar -> next AcCode; Name read-only, no tab stop; PAN after Kasar or not an Enter stop. **Why:** trained operators type blind; wrong order puts money into text boxes.

**Fix hint:** reorder fields in `PaymentForm.tsx` and `CashBankGrid.tsx`; `tabIndex={-1}` on the Name cell; Esc handler to Employee.

**Verify:** the desktop key sequence on the web: focus follows AcCode -> Remark -> Amount -> Kasar -> next row; Esc lands in Employee.

**Evidence:** C3-03; focus logs `lanes\C3\t3.mjs`, `t5.mjs`; [`cashrec-party-enter-desk.png`](../evidence/C3/cashrec-party-enter-desk.png) (cursor in It Desc), [`cashrec-amt-enter-desk.png`](../evidence/C3/cashrec-amt-enter-desk.png), [`cashrec-enter4-web.png`](../evidence/C3/cashrec-enter4-web.png), [`cashrec2-row2-web.png`](../evidence/C3/cashrec2-row2-web.png).

**Related rows:** U108 (same rule, Fine Jv), U212, U215.

## U204 — Cash/Bank header has no Time and Day boxes

**Severity / owner:** Low. WP-V1 (follow-up).

**Where:** Cash/Bank four menus; `TR_CASH.cs`.

**Scenario:** open Cash Received on both; change the date.

**Desktop (expected):** header `Vch No [00001] F1 Vch Date [01/12/2026] [HH:mm:ss] [Tuesday]`: `mDay`, `mTime` (`TR_CASH.cs:1282-1283`, `mDay` read-only at (464,47), `:1365-1374`); VCH_TIME saved as `mVchDate.Text + " " + mTime.Text` (`:3048`); weekday follows the date.

**Web (actual):** no time, no weekday in `PaymentForm.tsx`. Still reproduces: B38 (next number is a grey placeholder `00001`, not a value) and U116 (focus after save on the print-copy select).

**Needed:** read-only Time and Day boxes beside the date (not tab stops); Day = weekday of the voucher date. **Why:** visual parity; the time is part of the voucher.

**Fix hint:** reuse the Contra header pattern (`contra/page.tsx:312-319`, `weekday(vchDate)`) or `VoucherChrome` `showTime`.

**Verify:** header shows the current time and weekday; change date 01/12 -> 02/12: Day changes.

**Evidence:** C3-04; [`cashrec-open-desk.png`](../evidence/C3/cashrec-open-desk.png), [`cashrec-open-web.png`](../evidence/C3/cashrec-open-web.png), [`cashrec-save1-desk.png`](../evidence/C3/cashrec-save1-desk.png), [`cashrec-after-save-web.png`](../evidence/C3/cashrec-after-save-web.png).

**Related rows:** B38, U116, U216.

## U205 — Item: the form is taller than 1366x768

**Severity / owner:** Low. WP-M1 (follow-up).

**Where:** Master > Item, `/masters/items`.

**Scenario:** browser window 1366x768, open the page; Tab to Bag Weight.

**Desktop (expected):** whole form Pr Code to Bag Weight and Print/Save/Cancel/Delete/Exit visible without scrolling ([`item-open-desk.png`](../evidence/C5/item-open-desk.png)).

**Web (actual):** form ends at y~725 with Item Type / Trade Type / Stk Display; the five buttons are below the fold; at Bag Weight the page scrolls and the heading and Pr Code leave the screen. Trade Type box is 28 px and shows `Sl` for `SL`.

**Needed:** all boxes and the button bar visible at 1366x768; Trade Type wide enough for 2 characters. **Why:** the operator loses context and cannot see Save.

**Fix hint:** use the shared fixed action bar Address got (U111); move Item Type / Trade Type / Stk Display beside Item Code as on the desktop.

**Verify:** at 1366x768 no vertical scroll; Trade Type shows `SL`.

**Evidence:** C5-08; [`item-open2-web.png`](../evidence/C5/item-open2-web.png), [`item-s4-bag-enter-web.png`](../evidence/C5/item-s4-bag-enter-web.png), [`item-open-desk.png`](../evidence/C5/item-open-desk.png).

**Related rows:** U208, U111, U02.

## U206 — Daily Rate grid shows raw numbers and blanks for zero

**Severity / owner:** Low (display only). WP-M1 (follow-up).

**Where:** Other > Daily Rate, `/txn/daily-rate`, `MS_RATE.cs`.

**Scenario:** open with no saved day; Gold 76543 Enter, Silver 92345 Enter.

**Desktop (expected):** cells formatted `"0.00"` (`MS_RATE.cs:1489-1525`, :2316-2368): Touch `92.00`, `91.60`; Tax% `0.00`, `3.00`; PrTouch `0.00`/`90.00`; Rate10gm/TaxRate `70420.00`, `821.00`, `846.00`; PrRate `831.00`; boxes `76543.00`, `92345.00`.

**Web (actual):** `f2 = (v) => (v ? v.toFixed(2) : '')` (`daily-rate/page.tsx:49`) and some cells unformatted: Touch `92`, `91.6`, Tax% blank, PrTouch blank, Rate10gm `70420`. Calculated values equal on every row (916 70420, FGL 76543, GO 70420, C5G 821/846/831, FSL 923, SL 739); saved RATE_MAST equal.

**Needed:** every numeric cell two decimals, zero as `0.00`. **Why:** parity; blanks read as "missing".

**Fix hint:** `f2` returns `v.toFixed(2)` for 0; apply to touch, tax, purchase-touch, rate cells.

**Verify:** after the scenario cells read as the desktop list above.

**Evidence:** C5-12; [`dr-open-desk.png`](../evidence/C5/dr-open-desk.png), [`dr-silver-enter-desk.png`](../evidence/C5/dr-silver-enter-desk.png), [`dr-silver-enter-web.png`](../evidence/C5/dr-silver-enter-web.png).

**Related rows:** B31, B200 (CASH_AMT).

## U207 — Party Opening: the balance summary table differs

**Severity / owner:** Low. WP-M1 (follow-up).

**Where:** Master > Party Opening, `/txn/ac-opbl`, `TR_AC_OPBL.cs`.

**Scenario:** Party Code with opening 1000 Cr (`000205` / `100205`), Balance Type Amount; also a clean screen.

**Desktop (expected):** `MSG_AC` (`TR_AC_OPBL.cs:2327-2340`): columns `Sr.` | `AcGr` | `Account Name` | `Dr Balance` | `Cr Balance` (Ac Code hidden); rows `1  20  C5 RAMESH  -  1,000.00`; `Total :` row; `Differenc :` row (`:2409`) with the difference under the smaller side (`:2410-2412`). Row 1 VchDate shows 31/03/2023 (day before year start) on a clean screen.

**Web (actual):** `ac-opbl/page.tsx:421-450`: `Sr.` | `Code` | `Name` | `Cr` | `Dr` (Cr before Dr), Total row only, no group code, no Difference row; row-1 date empty (`dd/mm/yyyy`) until a party is loaded.

**Needed:** desktop headings and order, AcGr column, `Total :` and `Differenc :` rows; row-1 date defaults to the day before the year start. **Why:** the operator checks the opening difference before closing.

**Fix hint:** `ac-opbl/page.tsx` summary table and default row.

**Verify:** party with 1000 Cr: table equals the desktop rows above incl. `Differenc :  1,000.00`.

**Evidence:** C5-15; [`partyop-code-enter-desk.png`](../evidence/C5/partyop-code-enter-desk.png), [`partyop-open2-web.png`](../evidence/C5/partyop-open2-web.png).

**Related rows:** U109, B110.

## U208 — Party: the form is taller than 1366x768 and the action bar is below the fold

**Severity / owner:** Low. WP-M1 (follow-up).

**Where:** Master > Party, `/masters/party`, `MS_ACCT.cs`.

**Scenario:** window 1366x768, open Party.

**Desktop (expected):** Company Detail tab, opening box, photo buttons and Print/Save/Cancel/Delete/Exit all visible ([`party-open-desk.png`](../evidence/C1/party-open-desk.png)).

**Web (actual):** `scrollHeight` > 768; buttons at y = 847 (`webopen.mjs`: `@1025,847`); Birth Date and Ref By below the fold.

**Needed:** Save/Cancel/Exit visible without scrolling; keep all boxes (tab placement differences were rejected as old-build, see end). **Why:** operator cannot reach Save by sight.

**Fix hint:** same fixed action bar as Address (U111).

**Verify:** at 1366x768 all five buttons visible on open.

**Evidence:** C5-19; [`party-open-web.png`](../evidence/C1/party-open-web.png), [`party-open-desk.png`](../evidence/C1/party-open-desk.png).

**Related rows:** U205, U111.

## U209 — Sales item row: Enter order and columns differ from the desktop grid

**Severity / owner:** Medium. WP-T3. Effort M.

**Where:** Tran 1 > Sales, `/txn/sales`, `TR_SALE.cs` `TEXT_ENTRY_KeyDown`.

**Scenario:** new bill, party selected, cursor in item row 1, press Enter after every value (item `ORG`, Pcs 1, Gr Wt 10, rate 6000, labour 450).

**Desktop (expected):** `TR_SALE.cs:11896-13173`: Tag No, It Code (blank Enter -> help: 999 GOLD, GOLD ORNAMETNS, OLD GOLD), Print Name (box under grid), Design, Size, HuId, Pcs, Gr Wt (0.000 does not advance), stone grid (`ItCode ItName Pcs Weight Con% P/W Rate ItAmt NetAmt`, :8003-8556, :8167; blank Enter returns), Ls Wt, Net Wt (filled = Gr - Ls), It Rate, It Amt 60000.00, L Type G, Lbr Rate, Lbr Amt 4500.00, Oth Amt, Tot Amt, Tax % 0.00, Net Amt, next Tag No. Esc -> Disc Amt (:16393-16665).

**Web (actual):** Item, Tag, Pcs, Gross, Net Wt, Touch %, Rate, Making/g, Design, Size, Ls Wt, Lbr %, Oth Amt, next Item (`sales/page.tsx:1114-1117`); L Type, Lbr Amt, Tot Amt, Tax %, Net Amt only behind "Full grid (40 more columns)"; no stone grid. Verifier correction: Net Wt is derived (`lib/lineRecalc.ts:153` gross - less) and used on save, but not shown.

**Needed:** order Tag, Item, Design, Size, Pcs, Gross, Ls Wt, Net Wt (shown), Rate, Amount, L Type, Making, Making Amt, Oth Amt, Total, Tax %, Net Amt; Touch/Fine behind the full grid. **Why:** operators type the rate into Net Wt or never reach Ls Wt.

**Fix hint:** `sales/page.tsx` items table + Enter map; show the derived Net Wt; L Type select as in B205.

**Verify:** same keys on both apps visit the same cells; Net Wt shows 10.000 without typing; L Type shows G.

**Evidence:** C1-02; [`s1-grid-end-desk.png`](../evidence/C1/s1-grid-end-desk.png), [`s1-after-esc-desk.png`](../evidence/C1/s1-after-esc-desk.png), [`s1-item-enter-web.png`](../evidence/C1/s1-item-enter-web.png), [`s1-ready-web.png`](../evidence/C1/s1-ready-web.png); `node lanes\C1\wt.mjs txn/sales ...`.

**Related rows:** U220 (purchase twin), U120, U02, B205.

## U210 — Sales card/cheque bank account: no help after the amount

**Severity / owner:** Medium (first card sale refused, box hard to find). WP-T3.

**Where:** Tran 1 > Sales totals panel; `TR_SALE.cs` `TEXT_ENTRY_2_KeyDown`.

**Scenario:** C1-01 bill: Card 10000, Cash 55900, Kasar 20; on the web Save without opening "Desktop settlement and invoice fields".

**Desktop (expected):** after Card Amt Enter the cursor goes to the card account cell; Enter opens "DataCare HD Help" listing `BANK A/C 00075 BANK CURRENT A/C` and `CARD A/C 00040 SUNDRY D/R - CARDS`; pick fills name, then a % cell (`TR_SALE.cs:18522-19189`). Save without account refuses: `Please Select Card Bank Account And Try Because Card Amt <> 0......` (`:15042`), cheque: `Please Select Bank Account And Try Because Chq Rec Amt <> 0......` (`:15036`). Saved SL_DATA.CARD_AC 00040.

**Web (actual):** Save returns 400 with the same text (good) but the banner is below the fold (U100); the only entry is a plain text box `Card A/c` (and `Cheque Bank A/c`) in the collapsed `<details>` "Desktop settlement and invoice fields" (`sales/page.tsx:989-998`): no help, no name.

**Needed:** account picker beside Card and Cheque amounts; Enter after a non-zero amount opens the bank/card account list; pick fills code + name. **Why:** card sales cannot be saved without knowing a hidden box.

**Fix hint:** move card/cheque account into the settlement block as `LookupPicker` (bank/card groups), opened by the amount's Enter.

**Verify:** Card 10000 Enter: list opens; pick CARD A/C; Save succeeds without opening the collapsed panel; `SELECT "CARD_AC" FROM "SL_DATA" ...` = picked code.

**Evidence:** C1-03; [`s1-card-help-desk.png`](../evidence/C1/s1-card-help-desk.png), [`s1-card-desk.png`](../evidence/C1/s1-card-desk.png), [`s1-saved-web.png`](../evidence/C1/s1-saved-web.png), [`sales-desktop-settlement-open-web.png`](../evidence/C1/sales-desktop-settlement-open-web.png).

**Related rows:** B17 (Hallmark Sale twin), U100.

## U211 — Cash/Bank: remark text is not upper-cased and the apostrophe is kept

**Severity / owner:** Low. WP-V1F. Cash/Bank twin of U107.

**Where:** all four Cash/Bank menus; narration, grid remark, Chq Ac Name, Bank Name.

**Scenario:** Cash Received multi-line: `000201`/`100201`, remark `c3 ramesh's rct two a`, 1500, kasar 50; `000202`/`100202`, `c3 suresh rct two b`, 700; Save.

**Desktop (expected):** KeyPreview (`TR_CASH.cs:1719`) + `TR_CASH_KeyPress` (`:1095`, `:2862-2875`): `UCase` every key, `if (num == 0 || num == 39) e.Handled = true` (apostrophe dropped). CASH_DATA 001/00002 IT_DESC `C3 RAMESHS RCT TWO A` / `C3 SURESH RCT TWO B`; same in AC_DATA party/cash legs (101, 102, 201, 202) and ROJ_MEL_DATA. Kasar legs 103/104 have blank IT_DESC on both apps (verifier: not a difference).

**Web (actual):** stored as typed (`c3 ramesh's rct two a`) in CASH_DATA, AC_DATA party/cash legs and ROJ_MEL_DATA: `PaymentForm.tsx:317` `itDesc: narration` (35e1b188 `:312`), multi-line `:263`; `cashBank.ts` unchanged. Same on PAY/BKR/BKP (`c3 cp one` vs `C3 CP ONE`).

**Needed:** upper-case while typing, drop `'`; server applies the same to IT_DESC, CHQ_PRINT_NAME, BANK_NAME, REMARK_DATA. **Why:** remarks in ledger/day book/prints differ from desktop data; `'` breaks desktop string-built SQL.

**Fix hint:** shared `typed()` as in `addresses/page.tsx:128` on the cash/bank inputs; same transform in `cashBank.ts`.

**Verify:** type `c3 ramesh's rct`: box shows `C3 RAMESHS RCT`; `SELECT "IT_DESC" FROM "CASH_DATA" ...` and `"AC_DATA"` legs 101/102 return `C3 RAMESHS RCT`.

**Evidence:** C3-02; [`cashrec2-esc-desk.png`](../evidence/C3/cashrec2-esc-desk.png), [`cashrec2-row1-desk.png`](../evidence/C3/cashrec2-row1-desk.png), [`cashrec2-saved-desk.png`](../evidence/C3/cashrec2-saved-desk.png), [`cashrec2-before-save-web.png`](../evidence/C3/cashrec2-before-save-web.png), [`cashrec2-after-save-web.png`](../evidence/C3/cashrec2-after-save-web.png); `lanes\C3\cmp.mjs` CASH_DATA/AC_DATA/ROJ_MEL_DATA, book 001 vs RCT, voucher 00002.

**Related rows:** U107, B204.

## U212 — Contra: the grid cannot be reached with Enter

**Severity / owner:** Medium. WP-V2F. Contra twin of U108.

**Where:** Tran 1 > Contra Entry, `/txn/contra`, `TR_CONTRA.cs`.

**Scenario:** Vch No Enter, date `09122023`/`09122026` Enter, Enter (Cr/Dr DR), `00075`/`BANK` Enter, Enter, `c3 contra one's A` Enter, Enter, `5000` Enter, `00001`/`CASH` Enter, Enter, `c3 contra one b` Enter, `5000` Enter, Enter, Esc, Save.

**Desktop (expected):** `mVchDate_KeyDown` (`TR_CONTRA.cs:3247-3281`): after `SetDate`, for Contra `MSG.Col = 1; MSG.Row = 1; TEXT_ENTRY.Focus()` (Fine Jv only sends `{tab}`). Row 1 Cr/Dr -> AcCode -> Ac Name -> It Desc -> CrAmt (grey on DR) -> DrAmt; Enter appends row 2 at AcCode (`:2032-2075`, Cr/Dr of rows 2+ skipped). Day/Time never stops; Esc -> Employee (`:2974-2991`).

**Web (actual):** Voucher No -> date -> Day (read-only) -> Time (read-only) -> Employee -> `<select aria-label="Dr/Cr row 1">`, where Enter does nothing (`contra/page.tsx:313-319`, select `:388-399`; 35e1b188 `:319, :323, :395`). Grid reachable only by Tab/mouse. After AcCode the order matches. Re-checked after #365 (WP-V2F) and #369 (WP-A2F): row-1 select still has no Enter handling on `main`.

**Needed:** date Enter -> row-1 Cr/Dr; Enter on it -> AcCode; Day/Time `tabIndex={-1}`; Employee only via Esc. **Why:** a Contra cannot be typed without the mouse.

**Fix hint:** `contra/page.tsx` date onKeyDown and a select onKeyDown that advances.

**Verify:** the key sequence above fills a balanced voucher (totals 5000.00/5000.00) with Enter only; Esc lands in Employee.

**Evidence:** C3-05; [`contra-open-web.png`](../evidence/C3/contra-open-web.png), [`contra1-acc1-web.png`](../evidence/C3/contra1-acc1-web.png), [`contra1-filled-web.png`](../evidence/C3/contra1-filled-web.png), [`contra3-date-desk.png`](../evidence/C3/contra3-date-desk.png), [`contra3-esc-desk.png`](../evidence/C3/contra3-esc-desk.png); focus log `lanes\C3\t9.mjs`.

**Related rows:** U108, U217, U03.

## U213 — Cash/Bank delete: desktop texts missing

**Severity / owner:** Low. WP-V1F.

**Where:** Cash Received/Payment, Bank Received/Payment Delete.

**Scenario:** save Cash Payment 400 to C3 SURESH, load it (F1 or `00001` Enter), click Delete, confirm.

**Desktop (expected):** `TR_CASH.cs:3207-3225`: lock date check `You Cant Save and Delete This Voucher Becouse Lock Date is = <date> ....`, rights `You Have No Rights.....`, then Yes/No `Are You Sure To Delete This Voucher now?` (title MsgTitle), writes DELETE_DATA, deletes REMARK_DATA, TEMP_BOOK_DATA, AC_DATA, ROJ_MEL_DATA, CASH_DATA, then `Delete Success.` and CLEAR_DATA.

**Web (actual):** `PaymentForm.tsx:230` `window.confirm(\`Delete ${title} #${loadedVch}?\`)` (`Delete Payment #00001?`); after OK the rows go (DELETE 200), form resets, no message (`:234-236`). Contra already uses both desktop texts.

**Needed:** question `Are You Sure To Delete This Voucher now?`, after success `Delete Success.`; lock check before the question (with U122). **Why:** parity; operators expect a confirmation of success.

**Fix hint:** copy Contra's `removeContra` texts into `PaymentForm.tsx` `removeVoucher`.

**Verify:** delete a Cash Payment: confirm text and alert `Delete Success.`; `SELECT count(*) FROM "CASH_DATA" ... "VCH_NO"='00001'` = 0.

**Evidence:** C3-06; [`del-confirm2-desk.png`](../evidence/C3/del-confirm2-desk.png), [`del-success-desk.png`](../evidence/C3/del-success-desk.png), [`cpedit-deleted-web.png`](../evidence/C3/cpedit-deleted-web.png); web log `dialogs: ["confirm: Delete Payment #00001?"]`.

**Related rows:** U122, U119, U13.

## U214 — `<` / `>` voucher buttons missing on Cash/Bank, Contra and Fine Jv

**Severity / owner:** Low. WP-V1F (Cash/Bank), WP-V2F (Contra, Fine Jv).

**Where:** Cash Received/Payment, Bank Received/Payment, Contra, Fine Jv.

**Scenario:** Cash Payment with only 00001 saved: on new number 00002 click `<`, then `>`, then `>` again.

**Desktop (expected):** `BtnFirst_Click` / `BtnLast_Click` (`TR_CASH.cs:3516-3550`; `TR_CONTRA.cs:3283-3340`): `<` loads 00001, `>` returns to blank 00002, `>` again MsgBox `Last Record...` (`TR_CASH.cs:3550`, `TR_CONTRA.cs:3317`).

**Web (actual):** no buttons; ArrowUp/ArrowDown in Voucher No do the same walk and show `Last Record...` as a grey note (`components/VoucherNumberKeys.tsx`). Sales has ◀ ▶ in `VoucherChrome.tsx` (recorded in desktop-adaptations.md:68). After stepping back to the new number the cash screen stays in multi-line mode.

**Needed:** `<` and `>` buttons at the bottom-left of the action bar calling the same previous/next handlers; `Last Record...` shown. **Why:** mouse users have no way to browse vouchers.

**Fix hint:** reuse the Sales ◀ ▶ from `VoucherChrome` on these screens.

**Verify:** `>` on the last voucher -> new number; again -> `Last Record...`.

**Evidence:** C3-08; [`lt-click-desk.png`](../evidence/C3/lt-click-desk.png), [`gt-click-desk.png`](../evidence/C3/gt-click-desk.png), [`gt-click2-desk.png`](../evidence/C3/gt-click2-desk.png), [`cr-down1-web.png`](../evidence/C3/cr-down1-web.png), [`cr-up-last-web.png`](../evidence/C3/cr-up-last-web.png).

**Related rows:** N172/G179 (keys, done).

## U215 — Cash/Bank: Enter on a zero Amount moves on

**Severity / owner:** Low. WP-V1F.

**Where:** Cash/Bank single and grid Amount.

**Scenario:** Cash Payment: party `000202`/`100202`, remark `zero test`, Amount `0` Enter, Enter.

**Desktop (expected):** `TEXT_ENTRY_KeyDown` case 5 (`TR_CASH.cs:2305-2310`): `if (Conversion.Val(TEXT_ENTRY.Text) == 0.0) { TEXT_ENTRY.Focus(); return; }`: focus stays, total `0.00`; rows with Amount + Kasar = 0 are never inserted (`:3014`).

**Web (actual):** Enter moves on; Alt+S posts and the API answers 400 `amount must be positive` (plan cites `cashBank.ts:549` on 35e1b188). Blank Amount stopped by the browser tooltip `Please fill out this field.`. Contra's `amountKey` already keeps the focus.

**Needed:** Enter on Amount 0 keeps the focus (single and grid). **Why:** error found earlier and in the right place.

**Fix hint:** port Contra's `amountKey` into `PaymentForm.tsx` / `CashBankGrid.tsx`.

**Verify:** Amount 0, Enter: focus stays in Amount.

**Evidence:** C3-10; [`z-amt0-desk.png`](../evidence/C3/z-amt0-desk.png), [`z-amt0-again-desk.png`](../evidence/C3/z-amt0-again-desk.png), [`cr-zero-save-web.png`](../evidence/C3/cr-zero-save-web.png), [`cr-blank-save-web.png`](../evidence/C3/cr-blank-save-web.png).

**Related rows:** U203.

## U216 — Fine Jv header has no Time and Day boxes

**Severity / owner:** Low. WP-V2F.

**Where:** Tran 2 > Fine Jv Entry, `/txn/fine-jv`, `TR_CONTRA.cs` (FINE JV book).

**Scenario:** open Fine Jv on both; change the date.

**Desktop (expected):** `Vch No [00001] F1 Vch Date [01/12/2026] [21:43:30] [Tuesday] Item Type [Gold]`; `mDay.Text = Format(mVchDate, "dddd")` (`TR_CONTRA.cs:2369`); VCH_TIME = `mVchDate.Text + " " + mTime.Text` (`:2801`).

**Web (actual):** header Vch No (placeholder, B38), Book (FJV), Year, Location, Vch Date, Item Type, Employee (`fine-jv/page.tsx:320-375`; 35e1b188 `:265-305`); no Time, no Day. Year and Location are read-only boxes (`:327-332`, verifier correction: the tester called them editable). Contra on the web has Day and Time.

**Needed:** read-only Time and weekday beside the date; weekday follows the date; VCH_TIME = date + time. **Why:** parity with desktop header and stored time.

**Fix hint:** copy Contra's Day/Time inputs with `tabIndex={-1}`.

**Verify:** header shows time and weekday; change the date: weekday changes; saved CONTRA_DATA.VCH_TIME carries the time.

**Evidence:** C3-11; [`finejv-open-desk.png`](../evidence/C3/finejv-open-desk.png), [`finejv-open-web.png`](../evidence/C3/finejv-open-web.png).

**Related rows:** U204, U108, B109, G24.

## U217 — Contra shows a red `Dr must equal Cr` on an empty form and after a save

**Severity / owner:** Low. WP-V2F.

**Where:** Contra Entry, `/txn/contra`.

**Scenario:** open Contra; save a balanced voucher; look under the grid.

**Desktop (expected):** nothing shown; the refusal `You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....` appears only on Save (`TR_CONTRA.cs:2694`).

**Web (actual):** `const equal = total('DR') === total('CR') && total('DR') > 0` (`contra/page.tsx:77`; 35e1b188 `:82`) so zero totals are "not equal"; `{equal ? 'Balanced ✓' : 'Dr must equal Cr'}` (`:490`; 35e1b188 `:495`) shows the red chip on open and right after `Contra posted — Voucher #1`.

**Needed:** no red text while both totals are 0 (open, after save/cancel); chip only when an amount exists and totals differ. **Why:** a false error on a clean screen.

**Fix hint:** render the chip only when `total('DR') + total('CR') > 0`.

**Verify:** fresh Contra and the screen after a save show no red text; one-sided amount shows the chip.

**Evidence:** C3-12; [`contra-open-web.png`](../evidence/C3/contra-open-web.png), [`contra1-saved-web.png`](../evidence/C3/contra1-saved-web.png), [`contra-open-desk.png`](../evidence/C3/contra-open-desk.png).

**Related rows:** U212.

## U218 — Cash/Bank: after an update the voucher stays loaded

**Severity / owner:** Low. WP-V1F.

**Where:** Cash/Bank edit path.

**Scenario:** load Cash Payment 00001, Amount 400 -> 450, Save (web Alt+S). Bank Payment 900 -> 950, kasar 20 -> 30.

**Desktop (expected):** legs rewritten (AC_DATA 105 `000202` Dr 450, 106 `00001` Cr 450); then `CLEAR_DATA(); BtnPrint_Click(...)` (`TR_CASH.cs:3092-3103`): blank form, next Vch No (00002), today's date, `: Amt`, print box opens. (When opened from another form `FormVchNo` the form closes, `:3092-3096`.)

**Web (actual):** rows correct (BKP edit: AC_DATA 107 `100202` Dr 950, 108 BANK Cr 950, 109 Dr 30, 110 KASAR Cr 30); the voucher stays loaded, button `Update #00001`, banner `Saved — Voucher #1`, focus in Amount (`PaymentForm.tsx:301`, `:353` `else setLoadedVch(...)`). The in-page print is the recorded G101 adaptation.

**Needed:** after a successful update reset like a new save: blank form, next number as value, focus in Voucher No (print per G101). **Why:** the operator re-saves or edits the same voucher by mistake.

**Fix hint:** in both branches (`:301`, `:353`) call the reset used after a new save.

**Verify:** update a Cash Payment: form blank, Voucher No = next number, focused.

**Evidence:** C3-13; [`cp-edit-saved-desk.png`](../evidence/C3/cp-edit-saved-desk.png), [`cpedit-saved-web.png`](../evidence/C3/cpedit-saved-web.png), [`cr2-edit-saved-web.png`](../evidence/C3/cr2-edit-saved-web.png).

**Related rows:** U116, G101, B122.

## U219 — Purchase: Enter after Supplier walks extra boxes instead of entering the grid

**Severity / owner:** Medium. WP-T1.

**Where:** Tran 1 > Purchase, `/txn/purchase`, `TR_PURC.cs`.

**Scenario:** book 041, cursor in Vch No, Enter repeatedly; Supplier `100206`.

**Desktop (expected):** `tVchNo` (:14407) -> `mVchDate` (:14441-14473) -> `tBillNo` (Ref No; `tBillNo_KeyDown` sends `{TAB}`, :15664-15670) -> `tAcCode` (:14619) -> grid ItCode (`TEXT_PR`). Trace `tVchNo > mVchDate > tBillNo > tAcCode > TEXT_PR`.

**Web (actual) on `main`:** header VchNo -> Date -> Ref No (bound to bill no, `purchase/page.tsx:370-377` `refNo={billNo}`) -> Supplier, as on the desktop (fixed by #369). After Supplier: Supplier Name (:451) -> a second **Bill No** (:455) -> Tax % (:459) -> Discount (:463) -> Inter-state select (:470, Enter ignored). (On 35e1b188 the order was also Party before Bill No, and Date Enter did nothing: B121.)

**Needed:** Supplier Enter -> Item, line 1; remove the duplicate Bill No box; Name, Tax %, Discount, Inter-state not on the Enter path (tax/discount live in the totals panel, U220). **Why:** keyboard flow stops at a select.

**Fix hint:** `purchase/page.tsx:438-478` Enter map; drop the second bill box.

**Verify:** Supplier `100206` Enter -> focus on Item, line 1.

**Evidence:** C2-05; [`02-purchase-open-desk.png`](../evidence/C2/02-purchase-open-desk.png), [`04-purchase-gpt-desk.png`](../evidence/C2/04-purchase-gpt-desk.png), [`p1-filled-web.png`](../evidence/C2/p1-filled-web.png); `lanes\C2\trace.py`, `node lanes\C2\wt.mjs txn/purchase ...`.

**Related rows:** B121, U220, U221.

## U220 — Purchase item row: Oth Wt and L Type cells missing, no live totals panel

**Severity / owner:** Medium. WP-T1. Effort M. Purchase twin of U209.

**Where:** Tran 1 > Purchase item grid and totals; `PurchaseEntryForm.tsx`.

**Scenario:** enter the B205 line.

**Desktop (expected):** cells ItCode, ItName, Pcs, GrWt, (stone grid), OthWt, NetWt (filled), Touch, West%, Fine (filled), Rate, ItAmt (filled), L Type, LRate, LAmt, OthAmt, TotAmt, TaxPrc, NetAmt (`TR_PURC.cs:6540-6970`); live totals panel: Net Amt, Disc Amt, Tax Amt (`GST 3%`), Tcs Amt, Rof Amt, Total Amt, Cheque, Card, Cash, Kasar, Os Amt; after Esc: Disc, Tax, Tcs, Cheque, Card, Cash, Kasar, Employee (`:15112`). Saved PR_DETL.ITM_OTH_WT 0.345.

**Web (actual):** short grid Item, Tag, Pcs, Gross, Net Wt, Touch%, Rate, Making/g, Fine, Amount (`PurchaseEntryForm.tsx:126-161`); West % and Labour Amt only in the collapsed "Item row N desktop fields" (`:652`); no Oth Wt (ITM_OTH_WT saved 0), no L Type; totals only after scrolling: Total, Paid + Kasar, Outstanding (`:531-544`); no Net/Disc/Tax/Tcs/Rof lines. Money agrees on equal input (041/00001 total 5,78,860.00 both).

**Needed:** Oth Wt and L Type cells in the Enter path, West % and Labour Amt visible; live Net/Disc/Tax/Tcs/Rof/Total panel beside the grid. **Why:** operator cannot check tax/round-off before saving; Oth Wt lost.

**Fix hint:** `PurchaseEntryForm.tsx` short-grid columns and a totals panel component shared with Sales.

**Verify:** B205 line shows Oth Wt 0.345, L Type G in the Enter path; Tax 2,028.39 / Total 69,641 visible without scrolling; `PR_DETL.ITM_OTH_WT` = 0.345.

**Evidence:** C2-06; [`25-p1-totals-desk.png`](../evidence/C2/25-p1-totals-desk.png), [`43-p2-ready-desk.png`](../evidence/C2/43-p2-ready-desk.png), [`p1-filled-web.png`](../evidence/C2/p1-filled-web.png), [`p1-scroll3-web.png`](../evidence/C2/p1-scroll3-web.png).

**Related rows:** B205, U209, U219, U02.

## U221 — Wh Sales: Enter on Party goes to Party Name, which has no Enter handler

**Severity / owner:** Medium. WP-T4 (follow-up). From source only (desktop Wh Sales not run).

**Where:** Tran 1 > Wh Sales, `/txn/wholesale-sale`, `TR_WH_SALE.cs`.

**Scenario:** book WHS, Party `100206` Enter (name `C2 MEHTA` fills), then Enter 10 times.

**Desktop (expected):** `tAcCode_KeyDown` (`TR_WH_SALE.cs:14683-14703`): `if tAcCode == "00045"` -> `tAcName.Focus()`; else (unless `chkOthItmWtRemove` visible) `MSG.Col = 2` (or 1), `MSG.Row = 1`, `TEXT_ENTRY.Focus()` (TagNo of Issue line 1). `tAcName_KeyDown` `:15802-15833`.

**Web (actual):** focus lands on `wholesale-sale-party-name` (`WholesaleVoucherForm.tsx:994-999`, plain input with no Enter handler); every further Enter stays there.

**Needed:** Party Enter -> TagNo, Issue line 1; Party Name only for the walk-in account; Enter on Party Name advances. **Why:** keyboard dead end.

**Fix hint:** `WholesaleVoucherForm.tsx` party onPick/Enter: focus Issue row 1 TagNo; walk-in check by the company's walk-in code.

**Verify:** Party `100206` Enter -> focus `TagNo Issue line 1`.

**Evidence:** C2-08; `node lanes\C2\wt.mjs txn/wholesale-sale ...` trace; [`wh1-hdr-web.png`](../evidence/C2/wh1-hdr-web.png), [`wh1-saved-web.png`](../evidence/C2/wh1-saved-web.png).

**Related rows:** U104, B127, U219.

## G200 — No tag grid on the plain Purchase screen

**Severity / owner:** Gap, effort M. WP-T1.

**Where:** Tran 1 > Purchase, book 041 (Lite book type T), `TR_PURC.cs` second grid.

**Scenario:** desktop: after the item row press Esc: cursor in the tag grid; Enter on ItCode -> help, pick `999`; Enter -> TagNo `FNG00001` (generated); Enter -> Counter help (`001`). Web: the Tag cell of an item row only searches existing tags.

**Desktop (expected):** tag grid `ItCode, TagNo, Counter, Design, Size, HuId, Pcs, GrWt, LsWt, NetWt, LType, LbrRate, OthAmt, PrCost, Mrp, Image, KrCod`, generated tag numbers (`TR_PURC.cs:13297-13396`), BAR_DETL rows on save; PR_DETL.WITH_STOCK 'N' when the tag grid has a first cell (`:13149-13168`: `else if (MSG[1, 3] != "") WITH_STOCK = "N"`). An empty tag row giving WITH_STOCK 'N' is source behaviour, not a defect.

**Web (actual):** no tag-creation grid, no Counter on `/txn/purchase`. The API already writes BAR_DETL for tag lines (`purchase.ts:1380`) and Purchase HM creates tags, so the gap is screen-side.

**Needed:** tag grid on plain Purchase with generated Tag No and Counter help, posting BAR_DETL and MAIN_STOCK per tag. **Why:** tagged stock bought on a normal purchase cannot be created.

**Fix hint:** reuse the Purchase HM tag grid component in `PurchaseEntryForm.tsx`; feed the existing API fields.

**Verify:** purchase with 2 tag rows: `SELECT count(*) FROM "BAR_DETL" WHERE ... "CO_BOOK"='041' AND "VCH_NO"='<n>'` = 2, MAIN_STOCK 2 rows with the generated tag numbers.

**Evidence:** C2-07; [`25-p1-totals-desk.png`](../evidence/C2/25-p1-totals-desk.png), [`27-p1-before-save-desk.png`](../evidence/C2/27-p1-before-save-desk.png), [`p1-filled-web.png`](../evidence/C2/p1-filled-web.png).

**Related rows:** B06, B39, G01, B07.

## B128 — Win(2) note: Sales with a bill discount still reproduces

**Severity / owner:** High (statutory returns). WP-T3, WP-R3.

**Where:** Tran 1 > Sales, tax book (desktop `026 Gold Tax Invoice`, web `SL`).

**Scenario:** party `C1 RAMESH` (`000203`/`100203`), item `ORG`, Pcs 1, Gr Wt 10, rate 6000, labour 450/g (4,500), Disc 500, GST 3 %, Card 10000 (CARD A/C), Cash 55900, Kasar 20. Net 64,500, tax 1,920, total 65,920.

**Desktop (expected):** `Sales_GST` (`Ac_Tax.cs:92-96`) selects `A.NET_AMT, A.TAX_AMT/2, A.DISC_AMT, A.TOT_AMT+A.TDS_AMT-(...)` from SL_DATA: 2 rows NET_AMT 64500, DISC_AMT 500, TAX_AMT 960, TOT_AMT 65920. After save `UPDATE SL_DETL SET IT_TAX_AMT` (`TR_SALE.cs:16138-16158`) and `IT_DISC_AMT` (`:16168-16187`) spread the header values: IT_TAX_AMT 1920. B2CS subtracts once (`RP_GST.cs:2679-2683` `NET_AMT-A.DISC_AMT`); HSN = item amount - item discount (`:2718-2720, :2945-2964`).

**Web (actual):** SL/00001 TAX_DATA 64000 / 500 / 960 per row (`salePosting.ts:215-216` `NET_AMT: f.totals.taxable`); SL_DETL.IT_TAX_AMT 1935 (pre-discount, not spread from header 1,920). SL_DATA 64500/500/1920/65920 equal.

**Needed:** TAX_DATA.NET_AMT = SL_DATA.NET_AMT with DISC_AMT beside; IT_TAX_AMT / IT_DISC_AMT spread from the header. **Why:** GSTR-1 B2CS and HSN contradict the bills (Mac QA: B2CS 485,545 vs 487,045; HSN 629,789 / 18,893.68 vs 628,289 / 18,848.67).

**Fix hint:** `salePosting.ts:208-220` TAX_DATA base; line spread after save.

**Verify:** `SELECT "NET_AMT","DISC_AMT","TAX_AMT" FROM "TAX_DATA" WHERE ... "CO_BOOK"='SL' AND "VCH_NO"='<n>'` = 64500/500/960 per row; `SELECT "IT_TAX_AMT" FROM "SL_DETL" ...` = 1920.

**Evidence:** C1-01; [`s1-ready-desk.png`](../evidence/C1/s1-ready-desk.png), [`s1-save-dialog-desk.png`](../evidence/C1/s1-save-dialog-desk.png), [`s1-ready-web.png`](../evidence/C1/s1-ready-web.png), [`s1-saved-web.png`](../evidence/C1/s1-saved-web.png); `lanes\C1\dumpd.ps1 026 00001`, `node lanes\C1\dumpw.cjs SL 00001`.

**Related rows:** B206 (purchase twin), B116.

## B31 — Win(2) note: Daily Rate Enter chain still reproduces

**Severity / owner:** bug, effort S. WP-M1.

**Where:** Other > Daily Rate, `/txn/daily-rate`, `MS_RATE.cs`.

**Scenario:** date inside the year (desktop 15/11/2023, web 15/11/2026) Enter, `76543` Enter, `92345` Enter.

**Desktop (expected):** date Enter: `DISPLAY_DATA(); SendKeys.Send("{TAB}")` (`MS_RATE.cs:2296-2298`) -> Gold Rate (F1 button not in the tab order); Gold Enter formats `0.00` and sends `{TAB}` (`:2303-2310`) -> Silver; Silver Enter -> grid row 1 col 5 Rate10gm (`:2362-2366`).

**Web (actual):** date Enter -> the `F1` button (extra stop, focus trace `Enter -> BUTTON[button]`); Gold Enter stays in Gold (typing `76500` Enter `92000` left Gold = 76500.01, Silver empty); Silver Enter stays.

**Needed:** date -> Gold -> Silver -> grid Rate10gm, F1 button out of the Enter chain. **Why:** the silver rate is typed into the gold box.

**Fix hint:** `daily-rate/page.tsx` date and rate Enter handlers.

**Verify:** date Enter, 76543 Enter, 92345 Enter: focus Gold, Silver, first Rate10gm cell; RATE_MAST rows as desktop.

**Evidence:** C5-11; [`dr-date-enter-desk.png`](../evidence/C5/dr-date-enter-desk.png), [`dr-date-enter-web.png`](../evidence/C5/dr-date-enter-web.png); `lanes/C5/dr1.mjs`.

**Related rows:** U206.

## G104 — Win(2) note: URD book slot 1 must be the old-gold purchase account

**Severity / owner:** High (row). WP-T3.

**Where:** Company setup (book seeding) / Purchase book 043 Gold URD.

**Scenario:** book 043, supplier C2 MEHTA, bill `C2B4`, item `OG OLD GOLD`, Pcs 1, Gross 20, Net 20, Touch 80, Rate 5500 (88,000).

**Desktop (expected):** `Purc_Ledr` posts the purchase per item group (`D.PURC_AC`, keys 05/08) only when `ITM_TYPE = 'A'` (`Ac_Ledr.cs:395, :410`); for a G/S book (ITM_TYPE <> 'A', like 043) it posts to BOOK_DETL slot 1 (`:414, :419`, `B.SR_NO = 1`). Desktop 043/00002: AC_DATA Cr `000206` 88000 / Dr `00010` 88000; ROJ_MEL AC_CODE 00010 (`00010` = Old Gold purchase account, also GROUP_MAST.PURC_AC of `OG`).

**Web (actual):** 043/00001 Dr `PURCHASE` 88000, day book `PURCHASE`: web 043 BOOK_DETL slot 1 is PURCHASE, although `OLDGOLD` ("OLD GOLD EXCHANGE") exists and is PURC_AC of group OG.

**Needed:** when books 043/044 are seeded (the G104 row), BOOK_DETL SR_NO 1 = the old-gold (044: old-silver) purchase account. **Why:** trading account splits gold and old gold wrongly.

**Fix hint:** `web/apps/api/src/modules/ops/seedCompany.ts` (book list ~:239-300) and the URD book settings (`components/UrdBookSettings.tsx`).

**Verify:** new company, URD purchase of OG 20 g: `SELECT "AC_CODE","DR_AMT" FROM "AC_DATA" WHERE ... "CO_BOOK"='043'` debits `OLDGOLD`; `SELECT "AC_CODE" FROM "BOOK_DETL" WHERE "CO_BOOK"='043' AND "SR_NO"=1` = OLDGOLD.

**Evidence:** C2-02; [`53-urd-ready-desk.png`](../evidence/C2/53-urd-ready-desk.png), [`54-urd-save-desk.png`](../evidence/C2/54-urd-save-desk.png), [`p4-saved-web.png`](../evidence/C2/p4-saved-web.png); `lanes\C2\dumpd.ps1 043 00002 AC_DATA,ROJ_MEL_DATA`, `node lanes\C2\dumpw.cjs 043 00001 AC_DATA,ROJ_MEL_DATA`.

**Related rows:** B23, G06.

---

## Rejected or not filed (do not fix from this lab)

- Old 2020 build, not backed by the source (D13): Item Ght % / Oth Dtl Rate Type visibility and Enter stops (C5-01, C5-05), Item duplicate Pr+Gr prompt text (C5-09), Employee Day Hour (C5-10), Party tab placement (C5-13), Party Opening Dm columns / editable Gold Fine (C5-14); Bank Payment leg numbers 105-108 (web 107-110 follows `Ac_Ledr.cs:599-605`); Contra/Fine Jv AC_DATA.IT_DESC blank and HD_VCH_NO `00001` on the old build (web follows `Ac_Ledr.cs:842-846`).
- Contamination: purchase day-book differences (C2-04 extra party ROJ_MEL row) were caused by an open Sales tab on the desktop (`DC_Main.MsOldPurcSl/MsOldPurc`, `TR_PURC.cs:13692-13726`) and the old build.
- Desktop defect, web better: Tax % on the last grid row lost on the desktop (C5-18, `MS_TAX.cs:1284, :1886`): record as an adaptation.
- Open question for the lead (D10): web purchase ledger keys 03/06/16-19/56-57 follow the 2024-25 build; the current source uses 09/12/22-25.
- Lab limits: desktop Crystal print fails (`0x800A5036`), prints not compared; lock date and cash limit not changed (shared company settings).
