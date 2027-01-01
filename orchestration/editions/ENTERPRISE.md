# Enterprise edition: what it adds over Advance, and where the web stands

Lane EDN-AE (Win(2)), 2 Jan 2027. Phase 1: a catalogue from the desktop source only. Nothing was run, no desktop
screen was opened, no desktop data was written. Read [ADVANCE.md](ADVANCE.md) first: Enterprise includes everything
there, and the three menu lists compared (lab copy, vendor backup `docs/handbook/menu-editions.json`, code list
`MS_USER.cs:3464-4810`) are described at its top.

Paths: desktop source is `unified/src/csharp_nextdm/DataCareNext/` (cited as `File.cs:line`); the web is `web/`.

---

## 1. Summary for the owner

Enterprise is the top edition (ladder `MDI_FORM.cs:11106-11115`: `SM_TYPE IN ('E','A','P','U','S','B','L')`). It adds
menus for **several locations, touring salesmen, loyalty points, diamonds, stock limits and audit**, and it changes
many existing screens (about **106 code points**, section 5).

Menus:

1. **On the lab copy: 17 visible `E` rows.** Location and Admin Setting (Company); ItStk Limit, Point Mast, Diamond
   (Master); Stock Out, Stock In between locations (Transaction); and ten reports on the footer "More" list: Order
   Track, Graph Report, ItStk Level, Bill Wise Profit, User Report, Point Report, Design Move, Movement, Entry Check,
   Lot Report. (Plus 2 hidden rows, Size and Design.)
2. **The vendor backup and the code list add 17 more visible menus:** Amt Out / Amt In (cash between locations), Fine
   Purc (and hidden Fine Sales) for pure metal bought / sold by fine weight, Service Comm (commission / expense bill),
   Tag Wise Purc (purchase of ready tagged / hallmarked pieces); the six **Tour** menus of the Karigar tab (Stock Isu,
   Tour Order, Tour Sales, Stock Rec, Tour Report, Tour Tag); Labour Type, Design Book (and hidden Dm Size); Emp Sale,
   Oth Itm Rpt (More); Day Sales, Branch InOut (Scheme tab "Branch" section).

What changes inside existing screens (Enterprise only; section 5), the main ones:

- **Edit audit trail**: editing a saved sale, purchase, labour sale, wholesale, tour sale / order, sale order, sale
  return, tag split or scheme entry writes one USER_DATA row per changed header field (who, old, new); User Report and
  Entry Check read it.
- **Diamond detail**: a DmCode column in the item-detail grid of 23 voucher screens (sale, purchase, returns, tag
  opening, orders, approval, tour, e-invoice…), fed by the Diamond master.
- **Loyalty points in the retail sale**: points earned on the bill and points used, member lookup and referral.
- **Bill and item profit** on the sale, labour sale, wholesale and tour sale screens (with the Bill-profit setting and an
  administrator).
- **Order no. and employee columns**, **stock-limit warnings** from the weight-band master, a **party address update
  panel** on picking a party, **bill image** on the UAE / hallmark purchase, a **location filter** on GST and Rojmel,
  per-user **ledger visibility by account group**, the **user-request** queue for administrators, and the window title
  showing the location.

**Web, in one line:** every Enterprise menu of the backup has a web page or report route (PARTIAL or REPORT, none
certified; Stock Isu / Stock Rec reuse the approval pages), and of the screen changes the web already writes the edit
audit (in **every** edition, not only Enterprise), gates bill profit to Enterprise and has the user-request page and
the points module; DmCode columns, the address panel, stock-limit warnings and the location filters were not found.

Counts: lab 19 `E` rows (17 visible). Backup 36 `E` rows (34 visible + Fine Sales, Dm Size hidden). Code list 37
(adds Ledger Adjust, see ADVANCE.md). Catalogued below: **35 menus over 30 desktop form classes** (Size opens nothing).

## 2. Toolbar and side-list gating (MDI_FORM)

| Item | A | E | Source |
|---|---|---|---|
| Menu rows loaded | +A | **+E** | `MDI_FORM.cs:11106-11121` |
| Side title | "Advance" | "Enterprise" | `:11112` |
| User-request label "UReq : n" (pending requests) in the status area | — | **admin users** | `:11108-11111`, refreshed `:15471-15474`, count `:15783-15830`, click `:15849` |
| Karigar second section "Tour" (SM_CODE 21+) | hidden | **shown** | `:10776-10784` |
| Transaction list: slots 17-20 (bullion / location booking) hidden when the bullion setting is off | — | **yes** (UAE: 18-21) | `:11634-11646` |
| Gold / Silver target (grams per month from the yearly target) on the rate strip | — | **yes** | `:11298-11306` |
| Window title shows the location when not 00 | — | **yes** | `:15451-15456` |
| Footer "More" list (codes 75-90) | empty (rows are `E`) | **filled** | `elementPeople_Click` `:14401-14560` |
| Scheme tab second section "Branch" (Day Sales 25, Branch InOut 26) | — | when the company has more than one location | `:10805-10815` |

Order Track is also shown on the More list whenever the company's manufacturing type is B, whatever the edition
(`:14542-14547`). There are customer-specific exceptions that show Lot Report, Design Move or Bill Wise Profit to
named installations (`:14524-14541`); they are not listed here and should not be copied.

### Lab copy against the vendor backup

Lab `E` rows with SM_CODE: Company Location 10, Admin Setting 14; Master ItStk Limit 19, Point Mast 20, Diamond 27,
Size 26 (hidden), Design 31 (hidden); More 75-84; Transaction Stock Out 15, Stock In 16. The backup numbers the
Master rows 18 / 19 / 23 and adds Labour Type 21, Design Book 22, Dm Size 24 (hidden). The backup-only menus are in
section 3b. The web's tiers follow the backup (`web/packages/core/src/editionTable.ts`).

## 3. The catalogue, one row per menu

Status key and sizes as in ADVANCE.md.

### 3a. The 17 visible `E` menus of the lab copy

| Tab | Menu | SM_CODE | Desktop form (book) | What it does | Main tables | Prints | Settings | Web status | Size |
|---|---|---|---|---|---|---|---|---|---|
| Company | Location | 10 | `MS_LOCT` `MDI_FORM.cs:7463` | Branch master; creates the branch's books, counters and menu defaults; each location carries an account used by Amt / Stock transfers | W: LOCT_MAST, BOOK_DATA, BOOK_DETL, TABLE_MAST, MENU_DATA | — | — | PARTIAL `/masters/locations` (book cloning, 00 convention, delete guards) | M |
| Company | Admin Setting | 14 | `UT_SET_ADMIN` `MDI:7438` | Privileged company settings; a user of type U is refused ("User Cant Open This Form", `:7440-7444`) | W: CO_SET_NEW | — | — | PARTIAL `/settings` (not proven equivalent) | M |
| Master | ItStk Limit | 19 | `MS_STK_LIMIT` `MDI:7668` | Item / design weight bands: minimum pieces, labour, ghat per band | W: ITM_WT_MAST | — | MsStkLimitWithDesign | PARTIAL `/masters/item-stock-limits` | S |
| Master | Point Mast | 20 | `MS_POINT` `MDI:7678` | Loyalty point types: earn value, minimum points, point amount, eligible accounts | W: POINT_MAST, POINT_MEMB | — | point code | PARTIAL `/masters/points` | S |
| Master | Diamond | 27 | `MS_DM` `MDI:7688` | Diamond / stone codes, grading, purchase / sale rates | W: DM_MAST | — | — | PARTIAL `/masters/diamonds` | S |
| Transaction | Stock Out | 15 | `TR_INOUT` ("OUTWORD") `MDI:8031` | Sends tagged or loose stock to another location; shows the destination's voucher and book read-only | W: INOUT_DATA/DETL/IDTL, MAIN_STOCK − (`OutWord_Stk` `Ac_Stock.cs:348`), DM_DATA (`Dm_Out_Detl`, `TR_INOUT.cs:8003`); it appears to write the matching INWORD rows for the destination (`TR_INOUT.cs:8762-8809`, `:9133`, `:9590`) | not traced | — | PARTIAL `/txn/stock-out` | L (with Stock In) |
| Transaction | Stock In | 16 | `TR_INOUT` ("INWORD") `MDI:8054` | Receives it; from-location, voucher and book read-only (`TR_INOUT.cs:5282-5290`) | W: MAIN_STOCK + from INOUT_DETL, BAR_DETL and ITM_LOT_DETL (`InWord_Stk` `Ac_Stock.cs:358-372`); AC_DATA only in a customer-specific branch (`Stk_InOut_Ledr` `Ac_Ledr.cs:1997-2006`) | not traced | — | PARTIAL `/txn/stock-in` (catalog claims ledger and Rojmel effects: to re-check against the customer-only posting) | (with Stock Out) |
| More | Order Track | 75 | `RP_ORD_TRACK` `MDI:7195` | Orders through karigar issue / receipt, tag, sale, promised date | R: SL_ORD_DATA, AC_MAST, EMP_MAST, MAIN_STOCK, TAG_IMAGE_DATA | not traced | — | REPORT `/reports/order-track` | M |
| More | Graph Report | 76 | `RP_GRAPH` `MDI:7205` | Charts of sales / expenses by group, month, item, employee, karigar | R: AC_DATA, GROUP_MAST | chart | — | REPORT `/reports/graph-report` (table, not chart) | M |
| More | ItStk Level | 77 | `RP_STK_LEVEL` `MDI:7215` | Closing stock by item / design / weight band against the ItStk Limit minimums | R: MAIN_STOCK, ITM_WT_MAST, ITEM_MAST, LOCT_MAST | — | — | REPORT `/reports/item-weight-levels` | M |
| More | Bill Wise Profit | 78 | `RP_BILL_PROFIT` `MDI:7225` | Profit per bill or tag from sale value against fine, labour, other and purchase cost | R: SL_DETL, SL_PR_DETL, ITEM_MAST, RATE_MAST, BOOK_DATA | not traced | Bill-profit setting | REPORT `/reports/bill-profit` | M |
| More | User Report | 79 | `RP_USER` `MDI:7235` | Per user: vouchers, account totals, payment split, item activity, edit audit | R: USER_DATA, AC_DATA, MAIN_STOCK, SL_DATA, CASH_DATA, UPI_DATA | — | — | REPORT `/reports/user-report` | M |
| More | Point Report | 80 | `RP_ORDER` (CurRpt) `MDI:7255` | Points earned, used, balance per member, with detail | R: POINT_DATA, POINT_MEMB, POINT_MAST | — | — | REPORT `/reports/point-report` | S |
| More | Deisgn Move | 81 | `RP_STK_MOVE` `MDI:7245` | Tag stock by design × size or item × size; filtered by data type A in A/E (`RP_STK_MOVE.cs:1695`) | R: MAIN_STOCK, BAR_DETL, ITEM_MAST, WEIGHT_MAST | Excel | — | REPORT `/reports/design-move` | M |
| More | Movement | 82 | `RP_MOVEMENT` `MDI:7265` | Movement / sales by party, karigar, employee, product, area, state | R: AC_MAST, ITEM_MAST, BOOK_DATA, LOCT_MAST, AC_GROUP | — | — | **WRONG**: mapped to `/reports/item-stock-ledger` (catalog: not equivalent) | M |
| More | Entry Check | 83 | `RP_USER` (caption) `MDI:7275` | Audit of entered / edited vouchers; checked rows marked ENTRY_CHECK Y | R/W: USER_DATA, REPORT_DATA | — | — | REPORT `/reports/entry-check` (marking exists) | S |
| More | Lot Report | 84 | `RP_ORDER` (CurRpt) `MDI:7285`; also Karigar `:9195` | Lot issue, tags generated, remaining pieces / weight | R: LOT_DETL, AC_DATA, AC_MAST | — | — | REPORT `/reports/order-lot-zoom` (one-lot drill only; tier P on the web) | M |

Hidden lab rows: **Size** (Master 26) has no dispatcher case — it opens nothing; **Design** (Master 31) opens
`MS_STYLE` in Design mode (`MDI:7718`).

### 3b. Backup-only `E` menus (no lab row)

| Tab | Menu | SM_CODE | Desktop form (book) | What it does | Main tables | Prints | Settings | Web status | Size |
|---|---|---|---|---|---|---|---|---|---|
| ExtraTran (Extra) | Amt Out | 15 | `TR_LOCT_AMT` ("AMT OUT") `MDI:8375` | Cash / bank sent to another location | W: LOCT_AMT, AC_DATA (`Loct_Amt_Ledr` `Ac_Ledr.cs:1991-1994`: destination location's account Dr, own cash / bank Cr), ROJ_MEL_DATA, REMARK_DATA | not traced | — | PARTIAL `/txn/location-amount` | M |
| ExtraTran (Extra) | Amt In | 16 | `TR_LOCT_AMT` ("AMT IN") `MDI:8387` | Cash / bank received from another location | W: as Amt Out (`Ac_Ledr.cs:1987-1990`: own account Dr, source location's account Cr) | not traced | — | PARTIAL `/txn/location-amount` (one page for both) | (with Amt Out) |
| ExtraTran (Extra) | Fine Purc | 17 | `TR_FINE_SL_PR` ("FINE PURC") `MDI:8399` | Buys pure metal by fine weight with tax and rate fixing | W: CUT_DATA, CUT_DETL, CUT_STK_DETL, MAIN_STOCK (`Fine_CUT_Stk` `Ac_Stock.cs:545`), RATE_CUT_ISU, AC_DATA (`Fine_CUT_Ledr` `Ac_Ledr.cs:2040-2073`), TAX_DATA | not traced | — | PARTIAL `/txn/fine-sale` (shared) | L (with Fine Sales) |
| ExtraTran (Extra) | Fine Sales | 18 | `TR_FINE_SL_PR` ("FINE SALE") `MDI:8411`; hidden in the backup, visible in the code list (`MS_USER.cs:4542`) | Sells pure metal by fine weight | as Fine Purc, signs reversed | not traced | — | PARTIAL `/txn/fine-sale` | (with Fine Purc) |
| ExtraTran (Extra) | Service Comm | 22 | `TR_OTH_COMM` ("OTH COMM") `MDI:8435` | Commission / service bill with GST, TDS and tenders | W: PAY_DATA, PAY_DETL, AC_DATA (`Oth_Comm_Ledr` `Ac_Ledr.cs:1919-1948`: party Dr total+TDS, book account Cr net of GST, fixed GST account Cr, tenders, kasar, TDS account), TAX_DATA | not traced | — | PARTIAL `/txn/other-commission` | M |
| ExtraTran (Extra) | Tag Wise Purc | 23 | `TR_PURC_HM` ("TAG PURCHASE") `MDI:8447` | Purchase of ready tagged / hallmarked pieces with HUID and components | W: BAR_DATA/DETL/IDTL, MAIN_STOCK, AC_DATA, TAX_DATA, DM_DATA, LOT_DETL | not traced | — | PARTIAL `/txn/tag-wise-purc` (WP-28) | M |
| Karigar (Tour) | Stock Isu | 23 | `TR_TOUR` ("EMP ISU") `MDI:9205` | Issues stock to a touring salesman (employee custody) | W: APR_DATA/DETL/IDTL, BAR_DETL, MAIN_STOCK − to the employee (`Tour_Isu_Stk` `Ac_Stock.cs:565`, called `TR_TOUR.cs:5303`) | not traced | — | **WRONG**: shares `/txn/tour` (approval issue; EMP ISU not enforced) | L (tour set) |
| Karigar (Tour) | Tour Order | 24 | `TR_TOUR_ORD` ("TOUR ORDER") `MDI:9217` | Orders taken on tour, advance, delivery intent | W: SL_ORD_DATA/DETL/IDTL, SL_PR_DETL, SL_ORD_ADJ, AC_DATA (`Order_Ledr`, `TR_TOUR_ORD.cs:7611`), MAIN_STOCK (`Order_Stk` `:7617`) | not traced | — | PARTIAL `/txn/tour-order` | M |
| Karigar (Tour) | Tour Sales | 25 | `TR_TOUR_SALE` ("TOUR SALES") `MDI:9228` | Bills tour stock; posts like a wholesale sale | W: RATE_CUT_DATA/ISU/REC, APR_DETL, BAR_DETL, MAIN_STOCK (`Wh_Sale_Stk`, `TR_TOUR_SALE.cs:11258`), AC_DATA (`Wh_Sales_Ledr` `:11252`), DM (`Dm_Wh_Tour_Sale_Detl` `:11261`), TAX_DATA | not traced | — | PARTIAL `/txn/tour-sales` | L |
| Karigar (Tour) | Stock Rec | 26 | `TR_TOUR` ("EMP REC") `MDI:9239` | Takes unsold stock back from the salesman | W: APR_*, MAIN_STOCK + (`Tour_Rtn_Stk` `Ac_Stock.cs:575`, `TR_TOUR.cs:5295`) | not traced | — | **WRONG**: shares `/txn/tour-return` (approval return) | (tour set) |
| Karigar (Tour) | Tour Report | 27 | `RP_TOUR_ZOOM` `MDI:9251` | Per employee: issued, sold, returned, pending | R: APR_*, RATE_CUT_* | not traced | — | REPORT `/reports/tour-report` | M |
| Karigar (Tour) | Tour Tag | 28 | `RP_TOUR_ZOOM` `MDI:9261` | Tag-level tour status | as Tour Report | not traced | — | REPORT `/reports/tour-tag` | (with Tour Report) |
| Master | Labour Type | 21 | `MS_LBR_TYPE` `MDI:7698` | Labour codes and values by product / group / grading; used by the weight-band labour fill (section 5) | W: LBR_MAST, BAR_DETL | — | — | PARTIAL `/masters/labour` | S |
| Master | Design Book | 22 | `MS_DESIGN_BOOK` `MDI:7629` | Design parents with stones / materials, calculations, images for orders and manufacturing | W: DESIGN_DETL, DESIGN_IDTL, TAG_IMAGE_DATA | — | — | PARTIAL `/masters/design-book` | M |
| Master | Dm Size | 24 | `MS_STK_LIMIT` (Dm Size mode) `MDI:7748`, also Mfg `:10648`; hidden | Per-item diamond size weight / ghat / labour / rate | W: DM_SIZE | — | — | PARTIAL `/masters/diamond-sizes` | S |
| More | Emp Sale | 85 | `RP_EMP` `MDI:7295` | Employee sales and commission | R: EMP_MAST, ITEM_MAST, GROUP_MAST, BOOK_DATA; REPORT_DATA | not traced | — | REPORT `/reports/employee-sales` | M |
| More | Oth Itm Rpt | 86 | `RP_OTH_DETL` `MDI:7305` | Stone / diamond inward, outward, combined | R: DM_DATA, ITEM_MAST, GROUP_MAST, PRODUCT_MAST | 4 variants (catalog) | — | REPORT `/reports/other-item-report` | M |
| Scheme (Branch) | Day Sales | 25 | `RP_LC_SALE` `MDI:9403` | Daily / location sales by item, design, size | R: SL_* , LOCT_MAST (not traced) | Excel | — | REPORT `/reports/daily-sales` | M |
| Scheme (Branch) | Branch InOut | 26 | `RP_LC_INOUT` `MDI:9413` | Branch transfers in / out by item, product, date | R: INOUT_* (not traced) | Excel | — | REPORT `/reports/branch-inout` | M |

The web also tiers some pages Enterprise without an `E` menu of their own (`docs/handbook/web-route-editions.json`):
`/masters/conversions`, `/masters/franchise-accounts`, `/masters/item-weights`, `/reports/location-wise-sales`,
`/reports/stock-by-location`, `/txn/fine-inout`, `/txn/gold-book`, `/txn/membership`, `/utilities/user-request`.

## 4. Groups and their flows

**4.1 Several locations (Location, Stock Out / In, Amt Out / In, Day Sales, Branch InOut, location filters).**
Location creates a branch with its own books and an account. Stock Out (OUTWORD) takes stock out of the sending
location (MAIN_STOCK −, diamonds out) and, as far as read, writes the receiving INWORD rows; Stock In (INWORD) puts
the rows into the receiving location (MAIN_STOCK + from INOUT_DETL, BAR_DETL tags, ITM_LOT_DETL lots). No ledger
posting in general (only a customer-specific branch posts fine weight against the location accounts). Amt Out / Amt In
move money: each side posts against the other location's account (`Ac_Ledr.cs:1985-1995`). Reports: Day Sales and
Branch InOut (Scheme tab "Branch" section, only with more than one location); GST and Rojmel show a location filter
(`RP_GST.cs:1643`, `RP_ROJMEL.cs:2988`); the title bar shows the location.

**4.2 Touring salesmen (Stock Isu → Tour Order / Tour Sales → Stock Rec; Tour Report, Tour Tag).**
Stock Isu moves tags to an employee's custody (MAIN_STOCK out with the employee as account); Tour Order and Tour Sales
are taken in the field (order posting / wholesale-sale posting); Stock Rec brings unsold pieces back. The reports show
issued − sold − returned. How Tour Sales' stock-out combines with the stock already issued was not traced (question).

**4.3 Loyalty points (Point Mast → sale → Point Report).**
Point Mast defines the point type. In the retail sale (Enterprise only) a member picked as party earns points on the
bill (POINT_DATA row SR_NO 1, sign +, `TR_SALE.cs:15609-15636`) and may use points (SR_NO 2, sign −, `:15637+`); the
balance is Σ + − Σ − (`TR_SALE.cs:19061`); a referral member can be recorded; new members are added to POINT_MEMB
(`TR_SALE.cs:20644`). Deleting the sale deletes its point rows (`TR_SALE.cs:16153`). No ledger posting for points was
seen. Point Report reads POINT_DATA.

**4.4 Diamonds (Diamond, Dm Size, Design Book, DmCode columns, Oth Itm Rpt, Stone/Dm-Cf).**
The Diamond master feeds a DmCode column in the item-detail grid of 23 voucher screens; Dm Size gives per-item size
defaults; the tag stock report offers a diamond / stone summary print (`RP_TAG.cs:8647`); the Settings column chooser
hides the Dm* columns of TAG_IDTL below Enterprise (`UT_SETTING.cs:4829`); Oth Itm Rpt reports DM_DATA movements.

**4.5 Stock limits and labour by weight band (ItStk Limit, Labour Type, ItStk Level).**
ItStk Limit stores bands per item (and design when the setting says so). In Enterprise the purchase, sale order and tag
opening check the band when a new line is added (`TR_PURC.cs:10344`, `TR_SALE_ORD.cs:7838`, `TR_TAG_OPBL.cs:8786`),
and tag opening / stock in fill labour from the band's labour code (`TR_TAG_OPBL.cs:7730`, `TR_INOUT.cs:4267`).
ItStk Level reports shortfalls.

**4.6 Audit and control (edit audit, User Report, Entry Check, Admin Setting, user requests).**
Enterprise voucher screens keep the header as loaded (`VchOldData`) and, on saving an edit, insert one USER_DATA row
per changed column (e.g. `TR_SALE.cs:14076` and `:16022-16050`). User Report and Entry Check read USER_DATA; Entry
Check marks rows checked. **User requests:** in every edition, F1 on the date of a saved voucher in edit mode opens a
request form that stores a reason (`TR_CASH.cs:3466-3472`, `UT_USER_REQUEST.cs:383-400`; 56 voucher screens call it);
only Enterprise shows administrators the pending count (`MDI_FORM.cs:15783-15830`) and the Reminder screen's request
list with approve / reject (`RP_REMINDER.cs:1827`, `:1869-1900`, `:4491-4507`, `:4519`). No consumer of the approved
state was found outside the Reminder screen (not verified further).

**4.7 Extra vouchers (Fine Purc / Sales, Service Comm, Tag Wise Purc).** Postings in section 3b.

**4.8 Analysis reports (More list).** Order Track, Graph Report, Bill Wise Profit, Movement, Design Move, Lot Report,
Emp Sale: read-only, some write REPORT_DATA for printing.

## 5. Lower-edition screens that behave differently in Enterprise

Of the 187 classified `MsSoftType` points (method in ADVANCE.md section 5), **106 are Enterprise-only**:

| Group | Hits | File:line | What differs in Enterprise | Web today |
|---|---|---|---|---|
| DmCode column in item detail | 23 | `TR_SALE.cs:7955`, `TR_PURC.cs:5339`, `:7579`, `TR_SALE_HM.cs:5348`, `TR_SALE_LBR.cs:5219`, `TR_SALE_ORD.cs:4623`, `TR_SALE_RTN.cs:2927`, `:5148`, `TR_SALE_RTN_UAE.cs:3555`, `TR_SL_EBILL.cs:3587`, `TR_SL_PR_ITEM.cs:3239`, `TR_TAG_OPBL.cs:3996`, `TR_TAG_SPLIT.cs:4178`, `:6707`, `TR_TAG_WT_DIFF.cs:4595`, `TR_TOUR.cs:2020`, `TR_TOUR_ORD.cs:3760`, `TR_TOUR_SALE.cs:6142`, `TR_VP.cs:2833`, `TR_WH_SALE.cs:7131`, `TR_WH_SALE_RTN.cs:3418`, `TR_APR_ISU.cs:2437`, `TR_MFG_ORD_ISU.cs:2792` | A "DmCode" column (width 875-900) in the component grid; hidden below Enterprise | DM codes exist in masters / lookups (`web/apps/api/src/modules/masters/lookup.ts`); the column in the voucher grids was not found |
| Edit audit (USER_DATA) | 21 | `TR_SALE.cs:14076`, `:16022`, `TR_PURC.cs:11735`, `:13320`, `TR_SALE_LBR.cs:8255`, `:9519`, `TR_SALE_ORD.cs:8528`, `:9596`, `TR_SALE_RTN.cs:10014`, `:13370`, `TR_TAG_SPLIT.cs:9444`, `:10689`, `TR_TOUR_ORD.cs:6790`, `:7646`, `TR_TOUR_SALE.cs:10074`, `:11262`, `TR_WH_SALE.cs:12159`, `:13348`, `:17399`, `TR_MEMB_ENT.cs:4270`, `:4664` | Old header kept on load; one USER_DATA row per changed column on save of an edit | **built but not gated**: sale, purchase and sale return write it in every edition (`web/apps/api/src/modules/vouchers/fieldAudit.ts`, `web/apps/api/src/modules/sales/sales.ts:1770`, `web/apps/api/src/modules/purchase/purchase.ts:1229`); labour sale, wholesale, tour, orders, tag split, scheme entry not checked |
| Bill / item profit | 16 | `TR_SALE.cs:13919`, `:14480`, `:16654`, `:16825`, `:19157`, `TR_SALE_LBR.cs:8016`, `:8596`, `:10069`, `:11459`, `:11813`, `TR_WH_SALE.cs:11876`, `:14057`, `:15602`, `TR_TOUR_SALE.cs:9884`, `:11890`, `:13273` | With the Bill-profit setting and an administrator: "It Profit" per line and bill profit shown | **built and gated E** in the sale (`web/apps/api/src/modules/sales/billProfit.ts:207`, `web/apps/api/src/modules/sales/sales.ts:1992`); labour / wholesale / tour not checked |
| Loyalty points in the sale | 5 | `TR_SALE.cs:14617`, `:15611`, `:18040`, `:18339`, `:19049` | Points panel on totals row 14, earn and use rows, member balance | PARTIAL: `web/apps/api/src/modules/membership/membership.ts` keeps a points ledger with `INOUT_TYPE` I / O, while the desktop sale writes `ITM_SIGN` + / − (`TR_SALE.cs:15628`, `:19061`) — **to reconcile**; the web sale stores only SL_DATA.POINT_VAL (`web/apps/api/src/modules/sales/sales.ts:1398`) |
| Stock limit / weight-band labour | 5 | `TR_PURC.cs:10344`, `TR_SALE_ORD.cs:7838`, `TR_TAG_OPBL.cs:8786`, `TR_TAG_OPBL.cs:7730`, `TR_INOUT.cs:4267` | Band check on a new line; labour filled from the band | help exists (`web/apps/api/src/modules/masters/itemDesignHelp.ts`); the checks in vouchers not found |
| Party address update panel | 5 | `TR_SALE.cs:17172`, `:17521`, `:21234`, `TR_PURC.cs:14273`, `:14288` | Picking a party opens a panel with its address lines to update (`btnUpdate_Click` `TR_SALE.cs:20511`) | not found |
| Order no. column | 4 | `TR_SALE.cs:8685`, `TR_SALE_HM.cs:6077`, `TR_PURC.cs:8639` (Karigar Receipt only), `TR_TAG_OPBL.cs:5263` (also manufacturing type B / J) | "OrdNo" column in the line grid | not checked |
| Employee columns | 4 | `TR_SALE.cs:8870` (EmpCod), `MS_AUTO_ITEM.cs:1584`, `:3201` (EmpCom%), `MS_BOOK.cs:2113` (employee on the book) | Employee per line; employee commission % per item; default employee per book | item master knows EMP_COM (`web/apps/api/src/modules/masters/itemMaster.ts`); gating not checked |
| Bill image (UAE and hallmark purchase) | 4 | `TR_PR_SL_UAE.cs:7226`, `:7247`, `TR_PURC_HM.cs:6929`, `:6946` | Bill-image box; ordinary purchase has it from Pro (`TR_PURC.cs:11453`) | not built |
| Data type on tag opening | 2 | `TR_TAG_OPBL.cs:5471`, `:10011` | Tag opening takes the data type from a combo (shown in the C view) | the web's data-type feature is on in every edition (ADVANCE.md) |
| Sale from quotation | 1 | `TR_SALE.cs:15906-15925` | Saving a sale made from quotations deletes those quotation vouchers (SL_DATA / DETL / IDTL) | not found |
| Transfer-open on hallmark sale / UAE return | 2 | `TR_SALE_HM.cs:10141`, `TR_SALE_RTN_UAE.cs:7970` | "Transfer open" label (ordinary sale: A/E) | not found |
| Location filter | 2 | `RP_GST.cs:1643`, `RP_ROJMEL.cs:2988` | Location code / name filter shown; hidden below Enterprise | not checked |
| Ledger visibility by account group | 3 | `MS_AC_GROUP.cs:1416`, `:1467`, `:1481` | Account group gets a "user show" flag (USER_SHOW_GROUP column "LdrShow") | column exists in the web schema (`web/apps/api/src/modules/masters/generated-formfields.ts`); behaviour not checked |
| Item "Oth Itm Posting" | 1 | `MS_ITEM.cs:2757` | Box for OTH_DETL_POSTING (other-detail items posted separately) | the web item master reads / writes the flag (`web/apps/api/src/modules/masters/itemMaster.ts`); not gated |
| User-request list and button | 2 | `RP_REMINDER.cs:1827`, `:4519` | Reminder screen's request button and list | `/utilities/user-request` (tier E), dialogs in `web/apps/web/components/UserRequestDialog.tsx` |
| Sales zoom "Bill Wise" | 2 | `RP_SLPR_ZOOM.cs:4762`, `:5959` | Size button becomes "Bill Wise" with its own grid | not checked |
| Tag stock report | 2 | `RP_TAG.cs:3645` (employee-issue-less box, ticked), `:8647` (diamond / stone summary print) | as named | employee-issue-less option exists (`web/apps/api/src/modules/reports/tagStock.ts:73`) |
| Settings column chooser | 1 | `UT_SETTING.cs:4829` | Dm* columns of TAG_IDTL offered only in Enterprise | not checked |
| Rojmel Daily Work | 1 | `RP_ROJMEL.cs:2983` | as Advance (separate line) | not checked |

Inside MDI_FORM the Enterprise changes are those of section 2.

Enterprise-only checks also sit inside forms that are Pro menus (Scheme entry audit `TR_MEMB_ENT.cs:4270`, DmCode in
`TR_APR_ISU.cs:2437`). Customer-specific branches keyed on registration numbers are combined with several of these
checks (bill profit, tag-opening data type, group visibility); they are not listed and should not be copied.

## 6. Open questions — to check on the real desktop when it runs as Enterprise

1. Which Enterprise menu list ships (lab 17 visible, backup 34, code list)? The Tour and Amt menus are missing on the lab.
2. Stock Out: does saving it create the Stock In voucher at the other location by itself, or must the other location
   enter Stock In? Is there any ledger posting in a normal installation?
3. Tour: when Tour Sales bills a piece already issued by Stock Isu, is stock reduced twice, or does Wh_Sale_Stk skip it?
4. Points: how is the point value of a bill computed (POINT_MAST minimum / value), do used points reduce the bill
   amount or post anywhere, and do points expire? The web's I / O sign convention differs from the desktop's + / −.
5. Edit audit: which screens write it in a real Enterprise run, and should the web keep writing it in lower editions
   (today it does)? Owner decision.
6. User requests: after an administrator approves a request, what does the requesting user get (a one-time edit)?
   No consumer was found in the code.
7. Admin Setting: which settings are in it and which screens read them?
8. Party address panel: does it update AC_MAST directly on confirm?
9. Sale from quotation: confirm the quotation vouchers are deleted (not marked) when the sale is saved.
10. Movement: which web route should carry its six dimensions (the current mapping is wrong)?
11. Lot Report is tiered P on the web but is an `E` menu: which tier?
12. Bill image: why only Enterprise on the UAE / hallmark purchase but Pro on the ordinary purchase?

Not verified here: .rpt layouts, Admin Setting's field list, RP_LC_SALE / RP_LC_INOUT / RP_TOUR_ZOOM queries, the exact
INWORD rows written by Stock Out, POINT_MAST arithmetic, the approval consumer of user requests, and the web's handling
of the Enterprise-only columns in each grid.

## 7. Suggested build order for the web

1. **Owner decisions first** (no code): edit audit in every edition or Enterprise only; points sign convention; which
   menu list (lab / backup) the web mirrors.
2. **Locations** (L): Location master book cloning; Stock Out / Stock In as a paired transfer; Amt Out / Amt In with the
   location-account postings; location filters on GST / Rojmel; Day Sales / Branch InOut certification.
3. **Tour** (L): own Stock Isu / Stock Rec pages (not the approval pages), Tour Sales custody consumption, Tour Report /
   Tour Tag.
4. **Points** (M): sale earn / use rows, member lookup and referral, Point Report certification.
5. **Diamond detail** (M): DmCode column across the voucher grids, Dm Size, Oth Itm Rpt, the tag DM summary print.
6. **Weight bands** (M): stock-limit check and band labour in purchase / sale order / tag opening / stock in; ItStk Level.
7. **Small screen switches** (S each): order no. and employee columns, party address panel, bill image on UAE / hallmark
   purchase, sale-from-quotation delete, Sales zoom Bill Wise, group ledger visibility, Settings column chooser.
8. **Extra vouchers** (M each): Fine Purc / Sales, Service Comm, Tag Wise Purc to desktop parity and print.
9. **More reports** (M each): Movement on its own route, Order Track, Graph (chart), Bill Wise Profit, Emp Sale, Lot Report.
10. **Admin Setting and user requests** (M): field list, approve / reject consumer.
