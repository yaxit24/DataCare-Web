# Advance edition: what it adds over Pro, and where the web stands

Lane EDN-AE (Win(2)), 2 Jan 2027. Phase 1: a catalogue from the desktop source only. Nothing was run, no desktop
screen was opened, no desktop data was written. Companion file: [ENTERPRISE.md](ENTERPRISE.md) (Enterprise = Advance + `E`
rows + the Enterprise-only screen changes).

Paths: desktop source is `unified/src/csharp_nextdm/DataCareNext/` (cited as `File.cs:line`); the web is `web/`.
Menu lists compared (all read-only):

- **lab copy**: the `MENU_DATA` of this laptop's installation (read-only query; the same rows as
  `datacare-lab/findings/EDITION-MENUS.txt`);
- **vendor backup**: `docs/handbook/menu-editions.json` (source `NextMain.BAK`), which the web's edition table is
  generated from;
- **code list**: the full `MENU_DATA` rebuild that the User screen's Menu Update button writes
  (`MS_USER.cs:2501`, rows `MS_USER.cs:3464-4810`), and the single-row additions in `MS_UPDATE.cs`.

Web status comes from `docs/handbook/menu-catalog.jsonl`, the generated `web/packages/core/src/editionTable.ts`,
`docs/handbook/web-route-editions.json` and a look at the modules named below.

How a menu opens a form is as in [PRO.md](PRO.md) (ribbon button → side list from `MENU_DATA` → `AllBtn()` rights check
→ the tab's dispatcher; a voucher menu first asks for its book with `DC_Main.CurBookHelp("<MAIN_BOOK>")`).

---

## 1. Summary for the owner

Advance is Pro plus **a small set of menus** and **a large set of changes inside screens that already exist**. The
changes inside screens are the bigger part.

Menus (edition ladder `MDI_FORM.cs:11116-11121`: `SM_TYPE IN ('A','P','U','S','B','L')`):

1. **On this laptop's lab copy Advance adds only 3 menus:** Employee Jv (salary voucher), Tag Adjust (change a tag's
   classification or data type without a new tag), Stone/Dm-Cf (diamond / stone certificate print).
2. **The vendor backup and the code list add 7-8 more:** Bill Os Day and Bill Interest (outstanding by days, interest
   on overdue bills), Cust Entry and Cust Report (a small customer follow-up CRM), Style (style / model master),
   Labour Disc (labour discount and fixed wastage per item, with a campaign date window), Tag Split (split one tag into
   several), Ledger Adjust (book-driven ledger adjustment; Advance in the backup, **Enterprise** in the code list), and
   the hidden Lot Opening (lot-tracked item opening).

Screen changes that switch on in Advance (they apply in Enterprise too), about **78 code points in about 50 forms**
(section 5):

- **F1 narration help** on the voucher description in 39 voucher screens (pick a previously typed narration).
- **Style column** in the sale, purchase, wholesale, returns, tag opening, design book and stock in/out grids.
- **Data type A / B / C**: a second data set and a combined view, switched by a keyboard chord in the main window;
  stock and tag rows are re-stamped with the book's data type after sale / wholesale / sale return saves; Year End
  offers an "A and B data merge"; several reports filter by it.
- **Sale save checks**: a party marked *defaulter* cannot be billed on credit, and a party's amount limit blocks the save.
- **Labour discount campaign**: between the campaign dates the sale and wholesale grids fill the item's labour
  discount / fixed wastage automatically.
- **Sale screen extras**: Quotation and Transfer-open buttons, the "ornament issue on OS bill" box, mobile-number
  search in the party help, and typing a target net amount spreads the difference over the lines.
- **Reports**: Ledger "OS Day" button, Rojmel "Daily Work" button, Reminder "Web Data" list; Fine balance zoom only in
  the combined data view.
- **Main window**: an "Extra" side section on ExtraTran; the F2 Order Zoom item (already Pro); the Analysis "Advanced"
  header (also shown in Ultra).

**Web, in one line:** every Advance menu of the backup has a web page or report route (all PARTIAL or REPORT, none
certified), Bill Interest has none; of the screen changes, the web has the defaulter / limit checks (gated to A/E),
the data-type feature (on in every edition by owner decision) and some narration helps; the labour discount window,
Style column, quotation / transfer-open buttons, mobile search gating and net-amount spread were not found.

Counts: lab 3 `A` rows (all visible). Backup 12 `A` rows (10 visible + Main Menu, Lot Opening hidden). Code list 13
`A` rows (Bill Interest added, Lot Opening visible) minus Ledger Adjust (E there). Menus catalogued below: **12 named
menus over 11 desktop form classes** (Main Menu opens no form).

## 2. Toolbar and side-list gating (MDI_FORM)

| Item | P | A | E | Source |
|---|---|---|---|---|
| Menu rows loaded | P,U,S,B,L | **+A** | +A,E | `MDI_FORM.cs:11116-11121` (A), `:11106-11115` (E), `:11122-11127` (P) |
| Side title (SLMain) | "Pro" | "Advance" | "Enterprise" | `:11118` |
| F2 Ctrl Order Zoom item | shown | shown | shown | `:11119` |
| "Extra" second section on ExtraTran (SM_CODE 21+) | hidden | **shown** | shown | `:10743-10751` |
| Analysis footer "Advanced" header (codes 61-65) | hidden | **shown** | shown | `:14290-14293` (hidden for L, B, S, P; shown U, A, E) |
| Window tile menu | yes | yes | yes | `:14683` |
| Data type chord (Ctrl+A / Ctrl+B / Ctrl+C) and the red / green indicator | — | **yes** | yes | `:12556-12640` |
| Crm tab (Cust Entry / Cust Report) | — | rows exist | rows exist | opened from the Home button when the company's CRM setting is on (`:14208-14216`); its rows are `A` |

So in Advance **Employee Jv (ExtraTran 21)** sits under the "Extra" header, and **Bill Os Day / Bill Interest
(Analysis 61, 62)** sit under the Analysis "Advanced" header. Tag Adjust (10), Tag Split (11), Ledger Adjust (12) and
Stone/Dm-Cf (18) are ordinary slots of the Other list; Style (15), Labour Disc (20) and Lot Opening (12) of the
Master list.

There are customer-specific exceptions keyed on registration numbers in this area (toolbar items, extra menus); they are
not listed here and should not be copied.

### Lab copy against the vendor backup and the code list

| Menu | Lab | Backup | Code list | Web tier |
|---|---|---|---|---|
| Employee Jv (ExtraTran 21) | A | A | A (`MS_USER.cs:4546`) | A |
| Tag Adjust (Other 10) | A | A | A (`:3909`) | A |
| Stone/Dm-Cf (Other 18) | A | A | A (`:3937`) | A |
| Tag Split (Other 11) | — | A | A (`:3913`) | A |
| Ledger Adjust (Other 12) | — | **A** | **E** (`:3917`, also `MS_UPDATE.cs:27908`) | A |
| Style (Master 15) | — | A | A (`:3599`, `MS_UPDATE.cs:27660`) | A (`/masters/models`) |
| Labour Disc (Master 20) | — | A | A (`:3619`) | route `/masters/labour-update` (tier not A, see 3b) |
| Lot Opening (Master 12) | — | A, hidden | A, **visible** (`:3591`); hidden in `MS_UPDATE.cs:27768` | A (`/txn/item-lot`) |
| Bill Os Day (Analysis 61) | — | A | A (`:4601`, `MS_UPDATE.cs:28586`) | A (`/reports/bill-aging`) |
| Bill Interest (Analysis 62) | — | — | A (`:4605`, `MS_UPDATE.cs:6619`) | **no web row** |
| Cust Entry / Cust Report (Crm 01, 02) | — | A | A (`:4806-4810`) | A |
| Main Menu (Company 13) | S, hidden | A, hidden | A, hidden (`:3527`) | web dashboard |

The lab copy is this laptop's installation (LAB-SETUP): it has no Crm rows at all and fewer `A` rows. A shop running
Advance after a Menu Update would see the code list. Which list the vendor's current release ships is a question for
the vendor (section 6).

## 3. The catalogue, one row per menu

Web status key as in PRO.md: **EXISTS**, **PARTIAL**, **REPORT** (read route, not certified), **WRONG**, **MISSING**.
Size: S ≤ 2 days, M ≤ 1 week, L > 1 week for a lane (web to desktop parity, rough).

### 3a. The 3 `A` menus of the lab copy

| Tab | Menu | SM_CODE | Desktop form (book) | What it does | Main tables | Prints | Settings | Web status | Size |
|---|---|---|---|---|---|---|---|---|---|
| ExtraTran (Extra) | Employee Jv | 21 | `TR_EMP_JV` ("EMP JV") `MDI_FORM.cs:8423` | Salary voucher per employee: salary amount, paid amount and the paying account | W: EMP_DATA, AC_DATA (`Emp_Jv_Ledr` `Ac_Ledr.cs:1711-1722`), ROJ_MEL_DATA, REMARK_DATA | not traced | — | PARTIAL `/txn/employee-jv` (day/hour/rate semantics, print) | M |
| Other | Tag Adjust | 10 | `TR_TAG_CAN` ("TAG ADJ") `MDI:8581` | Re-classifies a live tag (data type, item fields) keeping the tag number; stock out/in of the same tag | W: BAR_CAN_DATA/DETL/IDTL, BAR_DETL, MAIN_STOCK (`Tag_Can_Stk` `Ac_Stock.cs:48`), DM rows (`Dm_Tag_Cancel_Detl`), lot (`StkAdj_Lot`) — calls at `TR_TAG_CAN.cs:5271-5275` | not traced | — | PARTIAL `/txn/tag-adjust` (no saved list / print) | M |
| Other | Stone/Dm-Cf | 18 | `TR_PHYSTK` ("SF PRINT") `MDI:8647` | Diamond / stone certificate rows from tags or typed details, with image; prints the certificate | W: BAR_CAN_DATA/DETL, TAG_IMAGE_DATA, TEMP_BOOK_DATA; the shared form also has counter-transfer stock calls (`TR_PHYSTK.cs:3650-3653`) — which run for SF PRINT not traced | DiamondSf (catalog) | — | PARTIAL `/txn/stone-dm-cf` (image import, certificate print) | M |

### 3b. Backup / code-list menus (no lab row)

| Tab | Menu | SM_CODE | Desktop form (book) | What it does | Main tables | Prints | Settings | Web status | Size |
|---|---|---|---|---|---|---|---|---|---|
| Other | Tag Split | 11 | `TR_TAG_SPLIT` ("TAG SPLIT") `MDI:8593` | Consumes parent tags, creates child tags; conserves pieces, weight, fine, cost, components | W: LBR_DATA, LBR_ISU_DETL, LBR_REC_DETL, BAR_DATA/DETL/IDTL, MAIN_STOCK (`Tag_Split_Stk` `Ac_Stock.cs:394`), AC_DATA (`Tag_Split_Ledr` `Ac_Ledr.cs:1949-1984`: labour amount and metal +/−), DM_DATA | labels | — | PARTIAL `/txn/tag-split` (lifecycle passed N19; acceptance open) | M |
| Other | Ledger Adjust | 12 | `TR_LEDR_ADJ` ("LD ADJUST") `MDI:8626` | Book-driven adjustment: amount difference and metal +/− against the book account | W: LDR_ADJ_DATA, AC_DATA (`Ledr_Adjust_Ledr` `Ac_Ledr.cs:2074-2103`, a fixed kasar-type account at `:2100`), ROJ_MEL_DATA | not traced | — | PARTIAL `/txn/ledger-adjust`; **tier A on the web, E in the code list** | M |
| Master | Style | 15 | `MS_STYLE` (caption "Style") `MDI:7728`; the same form serves "Design" and "Item City" | Style / model names used by the Style column (section 5) | W: MODEL_MAST (per catalog) | — | — | PARTIAL `/masters/models` (catalog: the menu mapping was wrong before correction) | S |
| Master | Labour Disc | 20 | `MS_AUTO_ITEM` (caption "Labour Disc") `MDI:7708` | Per item: labour discount %, fixed ghat %, fixed wastage %, and the campaign from/to dates (`MS_AUTO_ITEM.cs:2268-2287`, `:2687`, `:2701`) | W: ITEM_MAST.DISC_PRC, ITM_FIX_GHT_PRC, ITM_FIX_WEST_PRC; campaign dates | — | campaign dates | PARTIAL `/masters/labour-update` (no distinct Labour Disc mode) | S |
| Master | Lot Opening | 12 | `TR_ITM_LOT` ("ITM LOT") `MDI:7618` | Opening stock of lot-tracked items | W: ITM_LOT_DETL, MAIN_STOCK (`Item_Lot_Stk` `Ac_Stock.cs:36`), BAR_DATA, TAG_PRINT_DATA | labels | — | PARTIAL `/txn/item-lot` | M |
| Analysis (Advanced) | Bill Os Day | 61 | `RP_INOUT` (CurRpt "Bill Os Day") `MDI:7141` | Outstanding bills by days, gold / silver value type (`RP_INOUT.cs:3235-3247`, `:3285-3300`) | R: AC_DATA, AC_MAST, BOOK_DATA; REPORT_DATA for print | not traced | MsMetalType | REPORT `/reports/bill-aging` | M |
| Analysis (Advanced) | Bill Interest | 62 | `RP_INOUT` (CurRpt "Bill Interest") `MDI:7149` | Interest on overdue bills; value type hidden (`RP_INOUT.cs:3248-3254`) | R: as Bill Os Day (not traced further) | not traced | — | **MISSING** (no catalogue row, no route) | M |
| Crm | Cust Entry | 01 | `UT_CUST_ENTRY` `MDI:10681` | Customer visit / interest entry with employee and follow-up | W: CUST_DATA, CUST_DETL | — | CRM setting | PARTIAL `/txn/customer-entry` | M |
| Crm | Cust Report | 02 | `RP_CUST_CRM` `MDI:10671` | Follow-ups, item history, reminders; update / close a reminder | R/W: CUST_DATA, CUST_DETL, AC_DATA, TAG_IMAGE_DATA | — | CRM setting | REPORT `/reports/customer-crm` (update / close missing) | M |
| Company | Main Menu | 13 | none (hidden row) | — | — | — | — | n/a | — |

## 4. Groups and their flows

**4.1 Stock and tag tools (Tag Adjust, Tag Split, Lot Opening, Stone/Dm-Cf).**
Tag Adjust: the same tag goes out and back in with new attributes (`Tag_Can_Stk`), diamond sub-rows and lot rows follow;
no accounts. Tag Split: parents out, children in (`Tag_Split_Stk`), labour posted to the book account and metal
moved by `IT_TYPE` (`Tag_Split_Ledr`). Lot Opening: lot rows into MAIN_STOCK. Stone/Dm-Cf: certificate records and
print; stock effect for this book not traced.

**4.2 Extra accounting vouchers (Employee Jv, Ledger Adjust).**
Employee Jv (`Ac_Ledr.cs:1711-1722`): employee Cr / book salary account Dr for the salary; employee Dr / paying account
Cr for the amount paid. Ledger Adjust (`Ac_Ledr.cs:2074-2103`): party against the book account for the amount
difference (either side), metal weight +/− by item type, and a fixed adjustment account line.

**4.3 Labour discount campaign (Labour Disc → sale / wholesale).**
Labour Disc stores per-item discount and fixed wastage and the campaign dates. In Advance and Enterprise, when the
system date is inside the window, the retail sale fills the line's labour discount from the item (`TR_SALE.cs:12486`,
a second path `:12792` for DISC_PRC) and wholesale fills the fixed wastage (`TR_WH_SALE.cs:10837`). Below Advance the
fields exist but are not auto-filled.

**4.4 Receivable follow-up (Bill Os Day, Bill Interest, Ledger OS Day, defaulter / limit).**
Bill Os Day ages bills; Bill Interest charges interest on them; the Ledger report's OS Day button (`RP_LEDR.cs:4583`)
opens the same view per party; the account master's defaulter flag and amount / gold / silver limits
(`MS_ACCT.cs:5971-5979`) are enforced by the retail sale save (`TR_SALE.cs:14754-14800`).

**4.5 Customer CRM (Cust Entry, Cust Report).** Entry of customer interactions and follow-ups; the report lists and
closes reminders. Only reachable when the company's CRM setting is on.

**4.6 Data type A / B / C** — described in section 5 because it is a behaviour of existing screens, not a menu.

## 5. Lower-edition screens that behave differently in Advance

All `MsSoftType` checks outside MDI_FORM were classified: **247 hits in 70 files**; 202 mention A or E. Of those,
6 decide the edition itself (left out on purpose), 8 are false positives (a Lite-only touch-rate check whose line
contains a grid value `"E"`), 1 is a Basic-only check. The remaining **187** split into **78 that switch on in
Advance** (condition A or E), **3 that already switch on in Pro** (P, A or E: Item "Tag Oth Detail", purchase bill
image; see PRO.md) and **106 Enterprise-only** (see ENTERPRISE.md section 5). The 78 Advance points:

| Group | Hits | File:line (examples) | What differs in Advance | Web today |
|---|---|---|---|---|
| F1 narration help | 39 | `TR_SALE.cs:17705`, `TR_PURC.cs:14440`, `TR_CASH.cs:3772`, `TR_INOUT.cs:11444`, `TR_TAG_SPLIT.cs:11598`, … every voucher form (list below) | F1 on the description / narration opens a list of earlier distinct narrations of that voucher table shorter than the configured length | some screens have it (e.g. `web/apps/web/app/(app)/txn/sales/SaleVoucherNo.tsx:17` VchDescL column, Tag Split / Tag Cancel forms); not gated by edition; coverage of the 39 not checked |
| Style column | 8 | `TR_SALE.cs:8710`, `TR_PURC.cs:8431`, `TR_WH_SALE.cs:8009`, `TR_SALE_RTN.cs:3593`, `TR_WH_SALE_RTN.cs:4375`, `TR_TAG_OPBL.cs:5006`, `TR_INOUT.cs:3070`, `MS_DESIGN_BOOK.cs:2785` | A "Style" column (width 1200) appears in the line grid; hidden (width 0) below Advance | not found in the voucher grids |
| Data type A/B/C | 12 | `MDI_FORM.cs:12556-12640` (chord), `TR_SALE.cs:15929`, `TR_WH_SALE.cs:13310`, `TR_SALE_RTN.cs:13283`, `MS_UPDATE.cs:2709`, `:2803`, `MS_BOOK.cs:3107`, `TR_AC_OPBL.cs:2493`, `RP_STK_MOVE.cs:1695`, `:1868`, `:1901`, `RP_BALANCE.cs:2689`, `BtmSchm.cs:2689` | Ctrl+A / B / C in the main window switch the working data type (A main, B second set, C combined; an optional code-word table maps other keys); a small "- -" indicator is red for B, green for C. On save, sale / wholesale / sale return re-stamp BAR_DETL and MAIN_STOCK with the book's data type; the data refresh does the same; the book master shows a data-type field; account opening can be entered as B; Design Move filters by data type A; the Fine balance zoom opens only in C; Year End asks "A and B data merge transfer" in C | the web has data types in **every** edition (owner decision 2026-11-25, `web/apps/api/src/modules/rbac/editionGate.ts` `dataTypesEnabled`); the stock refresh's re-stamp is A/E-gated (`web/apps/api/src/modules/utilities/stockRefreshCorrections.ts:34`); the keyboard chord and the merge were not checked |
| Labour discount window | 3 | `TR_SALE.cs:12486`, `:12792`, `TR_WH_SALE.cs:10837` | Auto-fill of labour discount / fixed wastage from the item inside the campaign dates | campaign dates are a stored setting (`web/apps/api/src/modules/settings/settings.ts:24`); the auto-fill in the sale was not found |
| Ornament issue on OS bill | 4 | `TR_SALE.cs:13830`, `TR_BILL_TO.cs:4259`, `:5619`, `TR_MLT_PRO.cs:4661` | When the setting OS_BILL_ORNA_ISU is N, the sale shows a box and Bill-to-Bill / multi-product show an ornament button and walk the ornament grid | the setting is read by the web sale (`web/apps/api/src/modules/sales/sales.ts:717-728`); the edition gate and the box were not checked |
| Sale: Transfer-open and Quotation buttons | 1 | `TR_SALE.cs:13745` | On books other than 099, the sale shows "Transfer open" and a Quotation button | not found |
| Mobile search in party help | 3 | `TR_SALE.cs:17042`, `TR_SALE_ORD.cs:11880`, `TR_TOUR_ORD.cs:9807` | With the mobile-help setting on, typing more than 3 characters in the party code searches by mobile number; below Advance the setting does nothing | the setting is catalogued (`web/apps/api/src/modules/settings/settingsCatalog.ts`); edition gating not checked |
| Defaulter and credit limit | 2 | `MS_ACCT.cs:5971-5979`, `TR_SALE.cs:14754-14800` | Account master shows Admin Set, Defaulter, amount / gold / silver limits; the sale refuses a credit bill for a defaulter and for a party over its amount limit | **built and gated A/E** (`web/apps/api/src/modules/sales/saleSaveChecks.ts:119-121`, `:150`) |
| Net amount spread | 1 | `TR_SALE.cs:18053-18110` (`NetAmtChange`) | Typing a net amount in the totals spreads the difference over the lines (labour amount, or rate when no labour) | `web/packages/core/src/calc.ts` has a target-net helper; whether it matches and is gated was not checked |
| Ledger OS Day button | 1 | `RP_LEDR.cs:4583` | "OS Day" button on the ledger report | the web ledger has an ageing view refused only in L/B (`editionGate.ts` `ledgerAgeingRefusal`); the OS Day button itself not checked |
| Rojmel Daily Work | 1 | `RP_ROJMEL.cs:2979` (A, also UAE), `:2983` (E) | "Daily Work" button on the cash book | not checked |
| Reminder Web Data | 1 | `RP_REMINDER.cs:1823` | "Web Data" button caption blank below Advance | not checked |
| User rights list | 2 | `MS_USER.cs:1590`, `:1621` | The rights grid lists menus with SM_TYPE up to A | the web gates rights forms by `editionTable.ts` |

The 39 F1 narration screens: `TR_APR_ISU.cs:7512`, `TR_BUL_SALE.cs:9777`, `TR_CARD_REC.cs:3771`, `TR_CASH.cs:3772`,
`TR_DHRN_INTREC.cs:5318`, `TR_DHRN_ISU.cs:6065`, `TR_DHRN_REC.cs:6858`, `TR_INOUT.cs:11444`, `TR_JDT_REC.cs:7386`,
`TR_KR_ISU.cs:5970`, `TR_LEDR_ADJ.cs:3559`, `TR_LOCT_AMT.cs:3890`, `TR_MFG_GHAT_REC.cs:5536`, `TR_MFG_ISU_REC.cs:6925`,
`TR_MFG_ITEM.cs:8424`, `TR_MFG_KR_ISU_REC.cs:10468`, `TR_MFG_ORD_ISU.cs:7127`, `TR_MFG_ORD_REC.cs:8262`,
`TR_MFG_WITH_LOT.cs:7176`, `TR_OTH_PURC.cs:4503`, `TR_PR_SL_UAE.cs:9252`, `TR_PURC.cs:14440`, `TR_PURC_HM.cs:9261`,
`TR_REP_REC.cs:5545`, `TR_SALE.cs:17705`, `TR_SALE_HM.cs:12931`, `TR_SALE_LBR.cs:10418`, `TR_SALE_ORD.cs:10559`,
`TR_SALE_RTN.cs:15674`, `TR_SALE_RTN_UAE.cs:10075`, `TR_SL_EBILL.cs:8263`, `TR_SL_PR_ITEM.cs:7754`, `TR_TAG_CAN.cs:5928`,
`TR_TAG_OPBL.cs:12287`, `TR_TAG_SPLIT.cs:11598`, `TR_TAG_WT_DIFF.cs:9235`, `TR_TOUR.cs:5929`, `TR_TOUR_ORD.cs:8622`,
`TR_WH_SALE_RTN.cs:8419`. (Wholesale sale and Tour Sales have no such check.)

Inside MDI_FORM the Advance changes are those of section 2. Customer-specific branches keyed on registration numbers
sit next to several of these checks (for example `TR_SALE.cs:12486`, `:13745`); they are not listed and should not be
copied.

## 6. Open questions — to check on the real desktop when it runs as Advance

1. Which menu list does the vendor's current release ship: the lab's 3 `A` rows, the backup's 12 or the code list's
   13? Does Menu Update (User screen) change the lab copy to the code list?
2. Ledger Adjust: Advance (backup, web) or Enterprise (code list)?
3. Bill Interest: how is the interest computed (rate, days, from which date)? It has no web counterpart yet.
4. Data type: with the chord on B, which screens save into B, and what does the C view show in each report? Is the
   "A and B data merge" at Year End meant to be used? (The web already offers data types in every edition; confirm
   the owner decision still stands for the chord and the merge.)
5. Labour discount window: which date fields drive it, and does it also apply to wholesale labour and sale orders?
6. Sale Quotation / Transfer-open buttons: what do they open, and does the sale delete the quotation it came from
   (the Enterprise code at `TR_SALE.cs:15906` does)?
7. Net amount spread: confirm the rounding and which column absorbs the difference.
8. Style column: is it free text or a lookup on the Style master?
9. Stone/Dm-Cf: which stock calls run for the SF PRINT book (the shared form has counter-transfer calls)?
10. Crm tab: is it visible in Advance only when the CRM setting is on, and from which button?

Not verified here: .rpt layouts (binary), exact column lists of EMP_DATA / LDR_ADJ_DATA / CUST_*, the Bill Interest
formula, the F1 help's length setting, the data-type chord's code-word table, and whether every Advance narration
help exists on the web.

## 7. Suggested build order for the web

1. **Edition switches in existing screens** (small each, every Advance shop sees them): Style column; labour discount
   window auto-fill; Quotation / Transfer-open buttons; mobile search gating; net-amount spread check; OS-bill
   ornament box; F1 narration help on the remaining voucher screens. Keep the defaulter / limit checks as built.
2. **Data type**: confirm the owner decision covers the chord and Year End merge; otherwise keep as is.
3. **Bill Os Day / Bill Interest** (M): certify the ageing report, build Bill Interest.
4. **Tag tools** (M): Tag Adjust / Tag Split saved list and print; Lot Opening.
5. **Employee Jv, Ledger Adjust** (M): print and semantics; settle Ledger Adjust's tier.
6. **Style, Labour Disc** (S): dedicated Labour Disc mode with the campaign dates.
7. **Crm** (M): Cust Report update / close; both behind the CRM setting.
8. **Stone/Dm-Cf** (M): certificate print and image import.
