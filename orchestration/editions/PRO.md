# Pro edition: what it adds over Standard (and Ultra), and where the web stands

Lane EDN-P (Win(2)), 2 Jan 2027. Phase 1: a catalogue from the desktop source only. Nothing was run, no desktop
screen was opened, no desktop data was written.

Paths: desktop source is `unified/src/csharp_nextdm/DataCareNext/` (cited as `File.cs:line`); the web is `web/`.
The menu list is the `MENU_DATA` rows with `SM_TYPE = 'P'` (read-only query on the lab copy; the same 34 rows as
`datacare-lab/findings/EDITION-MENUS.txt`). The web status comes from `docs/handbook/menu-catalog.jsonl`, the
generated `web/packages/core/src/editionTable.ts`, `web/apps/api/src/modules/rbac/formCatalog.ts` and a look at the
pages and modules named below.

How a menu opens a form (all editions): a ribbon button sets `DC_Main.MsMainBtn` and fills the side list from the
`MENU_DATA` rows of that button (`MDI_FORM.cs:11369-11372`); a side item puts its name in `MsSideBtn`; `AllBtn()`
checks the user's `USER_SET` view right ("You Have No Rights.....") and calls the tab's dispatcher
(`MDI_FORM.cs:6957-7021`): `Analysis_Form` 7023, `Company_Form` 7319, `ExtraTran_Form` 8177, `Report_Form` 8772,
`Scheme_Form` 9275, `Dhiran_Form` 9427. A voucher menu first asks for its book with `DC_Main.CurBookHelp("<MAIN_BOOK>")`
and opens nothing when the company has no such book; the form then branches on the book's MAIN_BOOK
(`FormMainBook`). A report form shared by several menus branches on `DC_Main.MsUserRightForm` (the menu name).

---

## 1. Summary for the owner

Pro is Standard plus three new business areas and a set of analysis screens:

1. **Dhiran (gold loans), 12 menus.** The shop lends money (or gold/silver by weight) against pledged ornaments,
   collects interest, and releases the packet when the loan is repaid; it prints an outstanding letter and due lists.
   A mirrored "Loan" half records money the shop itself borrows (often by re-pledging customers' packets) and repays.
   Interest is monthly or daily, simple or yearly-compound, set per company.
2. **Scheme (customer savings schemes), 8 named menus + 1 blank row.** A customer joins a monthly scheme (amount or
   gold/silver weight), pays instalments, and at maturity the balance plus a bonus is set against a sale bill.
3. **Consignment, 4 menus (ExtraTran + Report).** Goods received from a supplier on consignment come into stock
   without a purchase bill (Consi Rec); unsold goods go back (Consi Isu); sold goods are turned into a purchase bill
   (Consi Purc); a report shows what is still held per supplier.
4. **Card Rec, 1 menu.** Settles a card payment against a bill, with the customer's card charge and the bank's charge.
5. **Analysis tab, 7 menus.** Last Visit, Stock Ledger, Order Zoom, Tag Detail, Stock Move, Delete Data (an audit list
   of deleted vouchers — it deletes nothing), Party InOut. Also the toolbar item **F2 / Ctrl Order Zoom**.
6. **Menu Set, 1 menu,** and the **Window tile menu** it configures.

Beyond new menus, Pro changes a few screens that already exist in lower editions (section 4): the sale bill's
Scheme Amt cell opens a scheme adjustment; the item master shows "Tag Oth Detail"; purchase shows a bill-image panel;
user rights list the Pro menus; the Settings screen hides one panel. Most other edition checks in the code are for
Advance/Enterprise, not Pro.

**Ultra (U)** adds **no menus** (no `SM_TYPE='U'` rows). It differs from Standard only in the toolbar and a few
screens: the **Scheme** toolbar button is shown (Standard hides it, `MDI_FORM.cs:11139`; Ultra hides only Dhiran,
`:11128-11133`) although every Scheme menu row is Pro, and the sale-bill scheme hook (section 4) already works in Ultra.
Pro shows both the Scheme and Dhiran buttons and the F2 Order Zoom item (`:11122-11127`).

**Web, in one line:** every Pro menu already has a web page or report route except **Loan Intrest**, but nearly all
are PARTIAL (create/print gaps, interest and posting rules unproven) and the consignment receive/return menus are
mapped to the approval (tour) pages, which is not the same business.

Counts: 34 `P` rows = Analysis 7, Company 1, Dhiran 12, ExtraTran 4, Report 1, Scheme 9 (one with an empty name).
33 named menus over **22 desktop form classes**. Web: 30 on their own surface (14 PARTIAL entry screens, 16 REPORT
routes not yet certified), 2 mapped to the wrong surface (Consi Rec, Consi Isu), 1 missing (Loan Intrest).

## 2. Toolbar and edition gating (MDI_FORM)

Edition ladder `MDI_FORM.cs:11106-11165` (cumulative `SM_TYPE IN (...)` menu query per edition):

| Item | L | B | S | U | P | A/E | Source |
|---|---|---|---|---|---|---|---|
| Menu rows loaded | L | B,L | S,B,L | U,S,B,L | P,U,S,B,L | +A (+E) | `:11106-11157` |
| BtnKrgr (Karigar) | hidden | shown | shown | shown | shown | shown | `:11157-11159` |
| BtnSchm (Scheme) | hidden | hidden | hidden | **shown** (no rows) | shown | shown | `:11139`, `:11148`, `:11161` |
| BtnDhrn (Dhiran) | hidden | hidden | hidden | hidden | **shown** | shown | `:11132`, `:11141`, `:11150`, `:11163` |
| BtnMfg | by company manufacturing type (`MsMfgType` J/M), not by edition | | | | | | `:11083-11100` |
| F2 Ctrl Order Zoom item | — | — | — | — | **shown** | shown | `:11113`, `:11119`, `:11125`; handler refuses only L and S `:14658` |
| Window tile menu (UT_WINDOW) | — | — | — | — | **yes** | yes | `elementMail_Click` `:14683` |
| "Extra" side section on Other/Report | — | — | yes | yes | yes | yes | `:10763`, `:10796` |
| "Extra" side section on ExtraTran | — | — | — | — | — | A/E | `:10743` |
| Analysis footer "Advanced" header (codes 61-65) | hidden | hidden | hidden | shown | hidden | shown | `:14290-14292` |
| Rojmel F11 / Tag Estimate Ctrl+F12 | refused | ok | ok | ok | ok | ok | `:14052`, `:14162` |

Also: a UAE company hides Scheme and (mostly) Dhiran whatever the edition (`:11181-11189`). There are a few
customer-specific toolbar exceptions keyed on registration numbers; they are not listed here.

Side-list slots: SM_CODE 01-20 fill the main section, 21+ fill the second section `SLMain2`, whose caption the
button sets: "Loan" for Dhiran (`:10834-10843`, so Loan Received..Loan Report sit under "Loan"), "Branch" for Scheme
only when the company has more than one location (`:10805-10822`), "Extra" for Other/Report.

## 3. The catalogue, one row per menu

Web status key: **EXISTS** page + API, **PARTIAL** exists with named gaps, **REPORT** read route exists, not
certified against the desktop, **WRONG** mapped to a different business surface, **MISSING**.
Size: S ≤ 2 days, M ≤ 1 week, L > 1 week for a lane (web rebuild to desktop parity, rough).

### 3a. Dhiran (BtnDhrn) — dispatch `MDI_FORM.cs:9427-9570`

Two families share three entry forms, told apart by `ENTRY_TYPE`: **D** (pledge: the shop lends, party group 15)
and **L** (loan: the shop borrows, lender group 01/03/04, `TR_DHRN_ISU.cs:5928`). `LOAN_TYPE` A amount, G gold,
S silver (metal loans kept in fine weight, 3 decimals).

| Tab | Menu | SM_CODE | Desktop form (book) | What it does | Main tables | Prints (.rpt) | Settings | Web status | Size |
|---|---|---|---|---|---|---|---|---|---|
| Dhiran | Dhrn Issue | 01 | `TR_DHRN_ISU` ("DHIRAN ISSUE") `MDI:9433` | Pledge loan: party, packet no, due date, loan type, amount, months (0-36), monthly %, advance interest, other charges, pledged item grid (gross/net wt, touch, fine, rate, value), renewal of an old issue | W: DHRN_ISU_DATA, DHRN_ISU_DETL, DHRN_DATA, AC_DATA, ROJ_MEL_DATA, MAIN_STOCK (metal loans only), TEMP_BOOK_DATA, REMARK_DATA, IMAGE_DATA/AC_IMAGE | DhrnIssue, DhrnIssueImg | DHRN_PRC default %, DHRN_IMG_PRINT, MsItmRateRof, lock date | PARTIAL `/txn/dhrn-issue`, `modules/dhrn/dhrn.ts` (packet residuals, interest variants, print) | L |
| Dhiran | Intrest Rec | 02 | `TR_DHRN_INTREC` ("INTREST RECIVED") `MDI:9457` | Interest receipt on an open pledge; optional part principal; kasar; rate-cut for metal loans | W: DHRN_REC_DATA, DHRN_DATA, AC_DATA, ROJ_MEL_DATA, MAIN_STOCK | DhrnIntRec | DHRN_INT_TYPE (M/D), INT_YEAR_DAYS, INT_DAY, DHIRN_COMPOUND | PARTIAL `/txn/dhrn-interest`, `dhrnInterest.ts` (compound/day rules, kasar, rate-cut, print) | L |
| Dhiran | Dhrn Rec | 03 | `TR_DHRN_REC` ("DHIRAN RECEIVED") `MDI:9445` | Redemption: principal + interest, advance adjustment, kasar, packet grid released (or re-issued) | W: DHRN_REC_DATA, DHRN_REC_DETL, UPDATE DHRN_ISU_DETL.PACKET_REC, DHRN_ISU_DATA.ISU_REC, DHRN_DATA, AC_DATA, ROJ_MEL_DATA, MAIN_STOCK | DhrnIntRec (same file) | as Intrest Rec | PARTIAL `/txn/dhrn-receipt`, `dhrnReceipt.ts` (partial release, guards, print) | L |
| Dhiran | Intrest All | 04 | `RP_DHRN_OS` (caption) `MDI:9480` | Open pledges (ENTRY_TYPE D) with accrued interest to a date | R: DHRN_ISU_DATA ⟕ DHRN_DATA, AC_MAST; **W on open**: recomputes DHRN_ISU_DATA.DHRN_REC_AMT (`RP_DHRN_OS.cs:3360`) | JmUdAmt (party ledger) | DHRN_INT_TYPE, DHIRN_COMPOUND | REPORT `/reports/dhrn-outstanding` (one endpoint for three menus) | M |
| Dhiran | Dhiran Report | 05 | `RP_DHRN_LOAN` `MDI:9469` | Report hub: khata-vahi, Form 8, Form 12, register, received summary, packet, item, stock | R: DHRN_DATA, DHRN_ISU_DATA; **W**: recompute on load (`RP_DHRN_LOAN.cs:2307`), rebuild rows CO_BOOK '999' (`:2892-2906`) | DhrnKhataVahi, Form8, Form12, DhiranReg, DhrnKhataVahiSumm, DhrnReceivedSumm, DhiranIssuRec, DhiranitemRpt, DhiranStock | — | REPORT `/reports/dhiran-report` (register/pending only) | M |
| Dhiran | Dhrn Os Letter | 06 | `TR_DHRN_INTREC` ("OS LETTER") `MDI:9490` | Saved outstanding-letter voucher; **no postings** (`TR_DHRN_INTREC.cs:4810`) | W: DHRN_REC_DATA only | DhrnOsLetter | DHRN_INT_TYPE | PARTIAL `/txn/dhrn-os-letter` — stateless letter, not a saved voucher | S |
| Dhiran | Dhrn Due | 07 | `RP_DHRN_OS` `MDI:9502` | Due list with packet filter and today's gold/silver rate | as Intrest All + RATE_MAST; REPORT_DATA for print | DharnDue | as Intrest All | REPORT `/reports/dhrn-outstanding` | M (with 04/24) |
| Dhiran (Loan) | Loan Received | 21 | `TR_DHRN_ISU` ("LOAN REC") `MDI:9512` | The shop borrows; grid links customer packets (re-pledge), sets their ISU_REC | W: DHRN_ISU_DATA/DETL, DHRN_DATA, AC_DATA (mirror), ROJ_MEL_DATA, MAIN_STOCK 'I' | DhrnIssue family | LOAN_INT_TYPE, OP_LOAN | PARTIAL `/txn/loan-received` | M |
| Dhiran (Loan) | Loan Intrest | 22 | `TR_DHRN_INTREC` ("LOAN INT ENTRY") `MDI:9524` | Interest the shop pays its lender; compounding always off (`TR_DHRN_INTREC.cs:4359`) | as Intrest Rec, mirrored; kasar acct 00042 | DhrnIntRec | LOAN_INT_TYPE | **MISSING** (the interest page is limited to INTREST RECIVED) | M |
| Dhiran (Loan) | Loan Issue | 23 | `TR_DHRN_REC` ("LOAN ISSUE") `MDI:9536` | The shop repays its lender | as Dhrn Rec, mirrored; MAIN_STOCK 'O' | DhrnIntRec | LOAN_INT_TYPE | PARTIAL `/txn/loan-issue` | M |
| Dhiran (Loan) | Intrest Isu All | 24 | `RP_DHRN_OS` `MDI:9558` | Open loans (ENTRY_TYPE L) with accrued interest, no compounding | as Intrest All | JmUdAmt | LOAN_INT_TYPE | REPORT `/reports/dhrn-outstanding` | (in 04) |
| Dhiran (Loan) | Loan Report | 25 | `RP_DHRN_LOAN` `MDI:9548` | Loan hub: Form 8/12/item hidden, ENTRY_TYPE L (`RP_DHRN_LOAN.cs:2292-2301`) | as Dhiran Report | LoanWisePacket, LoanStock, … | — | REPORT `/reports/loan-report` | (in 05) |

### 3b. Scheme (BtnSchm) — dispatch `MDI_FORM.cs:9275-9425`

Tables are the `AD_*` family: AD_MAST scheme, AD_MEMB member, AD_DATA instalment, AD_ADJ adjustment, AD_OS running
balance (OS_TYPE A paid +, D adjusted −, B bonus −).

| Tab | Menu | SM_CODE | Desktop form (book) | What it does | Main tables | Prints | Settings | Web status | Size |
|---|---|---|---|---|---|---|---|---|---|
| Scheme | Scheme Mast | 01 | `MS_PRODUCT` (CurMast "Scheme Mast") `MDI:9281` | Code, name, scheme account SCHM_AC, monthly amount, months, type A/G/S, bonus month; extra app fields when the app-scheme flag is on | W: AD_MAST (delete refused while AD_MEMB uses it, `MS_PRODUCT.cs:2754-2761`) | — | app-scheme flag (customer-specific) | PARTIAL `/masters/schemes` (generic CRUD) | S |
| Scheme | Member Mast | 02 | `MS_MEMB` `MDI:9291` | Member per scheme: contact, KYC, nominee, bank, referrer, employee; expiry = join + 364 days (12 months) else months×30 (`MS_MEMB.cs:5167-5180`); duplicate mobile blocked per scheme | W: AD_MEMB, IMAGE_DATA (QR) | MembVch | — | PARTIAL `/txn/scheme` enrol only; no member list/edit | M |
| Scheme | Memb Opening | 03 | `TR_MEMB_ENT` ("MEMB OPENING") `MDI:9301` | Opening instalments at year-open date; **no accounting** (`TR_MEMB_ENT.cs:4653-4659`) | W: AD_DATA (ENT_TYPE O), AD_OS | SchmRecVch | — | PARTIAL `/txn/scheme` toggle | S |
| Scheme | Memb Entry | 04 | `TR_MEMB_ENT` ("MEMB ENTRY") `MDI:9313` | Multi-member instalment grid; month steps per member; gold schemes: weight = amount ÷ (fine rate/10) | W: AD_DATA (E), AD_OS, UPI_DATA, AC_DATA (Dr cash/bank/UPI, Cr SCHM_AC, `Ac_Ledr.cs:1024`), ROJ_MEL_DATA | SchmRecVch, SchmPassBook | SCHM_WAPP (WhatsApp) | PARTIAL `/txn/scheme` single create; `modules/membership/scheme.ts` | M |
| Scheme | Memb Adjust | 05 | `TR_MEMB_ADJ` ("MEMB ADJUST") `MDI:9325` | Maturity against a sale bill: paid + bonus (typed) − less = ADJ_AMT (`TR_MEMB_ADJ.cs:1752`); optional expiry = adjust date | W: AD_ADJ (sale link), AD_OS (D + B rows), AD_MEMB.EXP_DATE, AC_DATA (`Ac_Ledr.cs:1036`: Dr SCHM_AC, Dr bonus acct, Cr party), ROJ_MEL_DATA | SchmAdj | — | PARTIAL `/txn/scheme` create only (`POST /scheme/maturity`) | M |
| Scheme | (blank) | 06 | — | Row with an empty name, SM_VIEW Y; dispatch has no empty case | — | — | — | n/a | — |
| Scheme | Scheme Report | 07 | `RP_ALL` (CurRpt) `MDI:9349` | Launcher: member detail, summary, monthly receipts, bonus, new members, daily receipts | R: AD_OS, AD_DATA, AD_MEMB | MembRpt/MembGoldRpt, MembSumm, SchmMonthRpt, MembOpenNew, MembDailyRecRpt | — | REPORT `/reports/scheme-adjustments` (one of seven modes) | M |
| Scheme | Scheme Ledger | 08 | `RP_CASH_BANK` (CurRpt) `MDI:9359` | Per member: paid, adjusted, bonus; Pending / Complete filter | R: AD_OS ⟕ AD_MEMB, EMP_MAST; TEMP_AD_DATA for print | SchmPassBook | — | REPORT `GET /scheme/passbook` (printable passbook only) | M |
| Scheme | Monthly Report | 09 | `RP_STK_LEVEL` (CurRpt) `MDI:9369` | Pivot: member × month of SUM(MEMB_AMT), total, last month; completed hidden unless With Adj | R: AD_DATA, AD_OS | — | — | REPORT `/reports/scheme-monthly` | S |

### 3c. Consignment, Card Rec (ExtraTran) and Consi Report (Report)

| Tab | Menu | SM_CODE | Desktop form (book) | What it does | Main tables | Prints | Settings | Web status | Size |
|---|---|---|---|---|---|---|---|---|---|
| ExtraTran | Consi Rec | 09 | `TR_APR_ISU` ("CON REC") `MDI:8327` | Goods in from a supplier on consignment; creates tags | W: APR_DATA, APR_DETL, APR_IDTL, BAR_DETL; MAIN_STOCK **+** (`Ac_Stock.cs:326`); **no AC_DATA** | ConsiBill | — | **WRONG**: catalogued on `/txn/tour-return` (approval return); web purchase code knows the CON REC book (`modules/purchase/linkedPurchase.ts`) | L |
| ExtraTran | Consi Purc | 10 | `TR_PR_SL_UAE` ("CON PUR") `MDI:8339` | Purchase bill for consigned goods that were sold/kept; consumes CON REC balance (APR_DETL.ADJ_* += , CON_ISU_REC) | W: PR_DATA, PR_DETL, PR_IDTL, APR_DETL, AC_DATA (purchase posting `Ac_Ledr.cs:273-372`), ROJ_MEL_DATA, TAX_DATA; **no stock** (`Purc_Stk` books exclude CON PUR, `Ac_Stock.cs`) | user-chosen .rpt | — | PARTIAL `/txn/consi-purchase`, `POST /consignment-purchases` | L |
| ExtraTran | Consi Isu | 11 | `TR_APR_ISU` ("CON ISU") `MDI:8351` | Return unsold consigned goods to the supplier from pending CON REC (`TR_APR_ISU.cs:7537`) | W: APR_DATA/DETL, UPDATE APR_DETL ADJ_GWT/ADJ_NWT/CON_ISU_REC; MAIN_STOCK **−**; no AC_DATA | ConsiBill | — | **WRONG**: catalogued on `/txn/tour` (approval issue) | M (with Consi Rec) |
| ExtraTran | Card Rec | 14 | `TR_CARD_REC` ("CARD ADJUST") `MDI:8363` | Card payment against a bill: card amount, customer commission, bank commission, cash paid, bank net | W: CARD_DATA, AC_DATA (`Ac_Ledr.cs:1788-1804`), ROJ_MEL_DATA; deletes DHRN_REC_DETL/DHRN_DATA of the voucher (reason unknown) | none found | lock date | PARTIAL `/txn/card-receipt`, `modules/finance/cardReceipt.ts` (no bill/loan selectors, no print) | M |
| Report | Consi Report | 14 | `RP_CONSI_APR` `MDI:8919` | Per supplier: gold/silver received, adjusted, balance net wt; drill to party ledger | R: APR_DETL (CON REC), AC_DATA | AcLedger, JmUdAmt | — | REPORT `/reports/consi-report`, `modules/reports/consiReport.ts` | S |

### 3d. Analysis tab (footer "Analysis" list) and Company

The Analysis list is the `elementCalendar` footer: codes 51-60, then an "Advanced" header and 61-65
(`MDI_FORM.cs:5973-5977`, filled at `:14294`). In Standard it has no rows.

| Tab | Menu | SM_CODE | Desktop form | What it does | Main tables | Prints | Settings | Web status | Size |
|---|---|---|---|---|---|---|---|---|---|
| Analysis | Last Visit | 51 | `RP_CUST` `MDI:7052` | Customers by last transaction date, groups 04/05/10/15/19/20/45 | **W on open**: UPDATE AC_MAST.LAST_VISIT/VISIT_TRAN from newest AC_DATA (`RP_CUST.cs:968-979`); R: AC_MAST, BOOK_DATA | AcLastVisit | — | REPORT `/reports/last-visit` (reads, does not store — correct choice) | S |
| Analysis | Stock Ledger | 52 | `RP_INOUT` ("Stock Ledger") `MDI:7062` | Item movement with opening before from-date; product-wise option | R: MAIN_STOCK, ITEM_MAST, BOOK_DATA | none found for this mode | MsCoStockMerge | REPORT `/reports/item-stock-ledger` — **web tiers it B, desktop menu is P** | M |
| Analysis | Order Zoom | 53 | `RP_ORDER` (default mode) `MDI:7072`, also F2 `:14654` | Per customer: order amount, adjusted, balance; drill to orders; opens TR_SALE_ORD | R: SL_ORD_DATA, SL_ORD_ADJ, AC_MAST, BOOK_DATA | JmUdAmt | — | REPORT `/reports/order-lot-zoom` — catalog says lot drill-down; desktop default path is the order balance (`RP_ORDER.cs:2623`): to check | S |
| Analysis | Tag Detail | 54 | `RP_TAG` ("Tag Detail") `MDI:7082` | Tag-level stock, components, image; hidden repair tool that rewrites voucher tables (`RP_TAG.cs:9746-9840`) | R: BAR_DETL, BAR_IDTL, MAIN_STOCK, TAG_IMAGE_DATA; scratch TAG_SUM_DATA, TAG_STOCK_PRINT | TagStkRpt, TagStkIdtlRpt, TagItmSumm, TagStkSummRpt, … | — | REPORT `/reports/tag-stock` (tier L, shared) | L (M report + M repair) |
| Analysis | Stock Move | 55 | `RP_STK_MOVE` ("Stock Move") `MDI:7092` | Tagged stock by design × size (WEIGHT_MAST columns) | R: MAIN_STOCK, BAR_DETL, ITEM_MAST, WEIGHT_MAST; W: fixes NULL ITM_SIZE (`RP_STK_MOVE.cs:1542`) | none (Excel) | — | REPORT `/reports/size-movement` | M |
| Analysis | Delete Data | 56 | `RP_ORDER` ("Delete Data") `MDI:7102` | **Audit list of deleted vouchers** by delete date (`RP_ORDER.cs:4894-4990`); deletes nothing | R: DELETE_DATA, BOOK_DATA | Excel | — | REPORT `/reports/delete-data` (needs the web's voucher deletes to fill an equivalent audit) | S |
| Analysis | Party InOut | 57 | `RP_INOUT` ("Party InOut") `MDI:7112` | Item in/out for one party | R: MAIN_STOCK by AC_CODE | AcLedger | — | REPORT `/reports/party-statement` — not proven the same as the item/metal mode | S |
| Company | Menu Set | 16 | `MS_WINDOW_SET` `MDI:7453` | Tile captions/visibility (TILE_DATA) and tile menu side (CO_SET_NEW.TILE_MENU) | W: TILE_DATA, CO_SET_NEW | — | — | PARTIAL `/utilities/window-tiles` (read-only table) | S |

## 4. Groups and their flows

**Dhiran (pledge, ENTRY_TYPE D).**
Dhrn Issue → (Intrest Rec)* → Dhrn Rec. Every voucher also writes one ledger of principal/interest/receipts in
DHRN_DATA (`Ac_Tax.cs:33-68`); the reports read DHRN_DATA, not AC_DATA.
- Issue posting (`Ac_Ledr.cs:1064-1102`): party Dr / cash Cr for the loan; party Dr / book account Cr for upfront
  interest and other charges; party Cr / cash Dr for advance interest collected. Metal loans post fine weight
  (IT_TYPE = loan type) instead of amounts.
- Interest receipt (`Ac_Ledr.cs:1150-1198`): party Cr / cash Dr; party Dr / book account Cr for interest; kasar to a
  fixed account; metal rate-cut to fixed gold/silver accounts.
- Redemption (`Ac_Ledr.cs:1105-1147`) as interest receipt plus principal; sets PACKET_REC / ISU_REC.
- Stock: only metal loans move MAIN_STOCK (fine item 999 / FSL), as the metal lent or returned
  (`Ac_Stock.cs:256-306`). **Pledged ornaments are never put into stock.**
- Interest (`TR_DHRN_INTREC.cs:5339-5579`, same in `TR_DHRN_REC`): days = to − from (+1 when INT_DAY = 2); type M
  counts 30-day months, a part month counts as a whole (`:5991`); compound only when ticked (default from
  DHIRN_COMPOUND): each full year's interest is added to principal, the rest simple (`:5400-5428`); 0 dp for amount,
  3 dp for metal. No grace or minimum-days rule was found.
- Dhrn Os Letter: a saved voucher that posts nothing. Reports: Intrest All / Dhrn Due (RP_DHRN_OS), Dhiran Report hub.

**Loan (ENTRY_TYPE L).** Loan Received (shop borrows, same form as Dhrn Issue, postings mirrored,
`Ac_Ledr.cs:1397-1436`) → Loan Intrest (shop pays interest, `:1438-1486`) → Loan Issue (shop repays, `:1489-1533`).
Reports: Intrest Isu All, Loan Report. Menu names read backwards from the shop's point of view: keep the desktop
names on the web but say in the page help what each does.

**Scheme.** Scheme Mast → Member Mast → Memb Opening (AD_DATA O, AD_OS +, no accounting) → Memb Entry (AD_DATA E,
AD_OS +, Dr cash/bank/UPI, Cr scheme account) → at maturity, from a sale bill's Scheme Amt cell, Memb Adjust (AD_ADJ,
AD_OS − D and B, Dr scheme account and bonus account, Cr customer) → the sale stores the amount in SL_DATA.SCHM_AMT
(`TR_SALE.cs:15066`) and deleting the sale deletes its AD_ADJ and postings (`TR_SALE.cs:16188-16196`). Year end carries
scheme balances (`BtmSchm.cs:3199-3263`). Reports from AD_OS / AD_DATA / AD_MEMB. An optional mobile-app scheme server
(customer-specific, `Module_Schm.cs:408`) pulls app-entered members and receipts into the local tables; out of scope.

**Consignment.** Consi Rec (stock +, tags made, no accounts) → either Consi Isu (goods back, stock −, source balance
reduced) or Consi Purc (purchase bill with full purchase posting and GST, source balance reduced, no stock move because
the goods are already in) → Consi Report (received − adjusted per supplier). Consi Rec/Isu share TR_APR_ISU with the
Lite Approval Isu/Rtn but differ: no BAR_DETL.APR_ISU flag, no DM_DATA, weights tracked in APR_DETL.ADJ_*, new tags
on receipt, print ConsiBill instead of AprBill.

**Card Rec.** A settlement voucher: party Cr / bank Dr (card + customer commission), party Dr / book account Cr
(commission), bank Cr / book account Dr (bank charges), party Dr / cash Cr (cash paid); no stock.

## 5. Lower-edition screens that behave differently in Pro

All `MsSoftType` checks outside MDI_FORM were classified (about 247 hits in about 69 files). Only these change
between Standard/Ultra and Pro (the rest are Advance/Enterprise or Lite/Basic only):

| File:line | Screen | Condition | Standard | Ultra | Pro | Web today |
|---|---|---|---|---|---|---|
| `TR_SALE.cs:18860` (else `:18883-18900`) | Retail Sale, totals row "Scheme Amt" | `L or S` → typed amount | typed | opens **Memb Adjust** | opens **Memb Adjust** | typed (the Lite behaviour) |
| `TR_SALE_HM.cs:13690` (`:13722`) | Hallmark Sale, same cell | same | typed | Memb Adjust | Memb Adjust | as Lite |
| `TR_SALE_ORD.cs:11225` (`:11243`) | Sale Order, same cell | same | typed | Memb Adjust | Memb Adjust | as Lite; `modules/sales/salesOrderScheme.ts:18` says the other-edition path is not built |
| `TR_TOUR_ORD.cs:9267` (`:9285`) | Tour Order, same cell | same | typed | Memb Adjust | Memb Adjust | (Enterprise page) |
| `MS_ITEM.cs:2753` | Item Master | `P or A or E` → show "Tag Oth Detail" (TAG_IDTL_COL) | hidden | hidden | **shown** | column read/kept, box not shown (`modules/masters/itemMaster.ts:50`) |
| `TR_PURC.cs:11453`, `:11477` | Purchase (Karigar Receipt and ordinary purchase) | `P or A or E` → bill-image check box and panel | hidden | hidden | **shown** | not built |
| `MS_USER.cs:1570-1625` | User Rights | rights rows filtered by `MENU_DATA.SM_TYPE` per edition | L,B,S | +U | **+P** | web gates by `editionTable.ts` |
| `UT_SETTING_MAIN.cs:8664` | Settings, panel 2 (Employee as user, description help length, mobile search, ornament issue on OS bill) | `L or S or P` → hidden | hidden | **shown** | hidden | settings catalogue; the consumers are A/E-only, so likely a desktop quirk |
| `TR_SALE.cs:17477-17485`, `TR_LEDR_ADJ.cs:3624-3632`, `TR_PR_SL_UAE.cs:9056-9064` | Account list on an unknown code | `IIf(S, "", AC_GR <> '15')` | group 15 shown | hidden | hidden | sale help does this (`modules/masters/lookup.ts:249-256`); ledger adjust / UAE not checked |

Inside MDI_FORM, lower-edition behaviour that changes in Pro: the Other and Report side lists already show "Extra" from
Standard; Pro adds the F2 Order Zoom item and the Window tile menu (section 2). Inside the Pro forms themselves the
only edition checks are for Enterprise (e.g. audit trail `TR_MEMB_ENT.cs:4270`, DmCode `TR_APR_ISU.cs:2437`) and
Advance/Enterprise F1 narration help. There are also customer-specific branches keyed on registration numbers
(roughly 5 in Dhiran, 12 in Scheme, 7 in TR_APR_ISU, 6 in RP_TAG); they are not listed and should not be copied.

## 6. Open questions — to check on the real desktop if the vendor agrees

1. Ultra shows the Scheme button with no Scheme rows: empty list, or the previous tab's list left on screen?
2. Scheme SM_CODE 06 has an empty name: is a blank item shown, and does clicking it do anything?
3. Order Zoom: the order-balance view (`RP_ORDER.cs:2623`) or a lot view? The web route is a lot zoom.
4. Dhrn Os Letter: is the saved voucher ever reopened/edited, or only printed? (web is stateless today.)
5. Interest: confirm monthly/daily and compound results on a few real pledges (part month = whole month; +1 day
   when INT_DAY = 2); the `Math.Pow` branch at `TR_DHRN_INTREC.cs:5434` looks inconsistent.
6. Do Intrest All / Dhiran Report really rewrite DHRN_ISU_DATA when opened (they do in the code)? The web should compute
   on read instead.
7. Memb Adjust: is the bonus always typed, or ever taken from the scheme's bonus month?
8. Sale bill in Pro: Scheme Amt cell opens Memb Adjust — what happens when the customer has no scheme or the book is
   missing; is the typed amount still possible?
9. Card Rec: why does it delete DHRN_* rows of the voucher; which bill types can it settle (sales, Dhiran)?
10. Consi Purc print: which .rpt files the book offers.
11. Tag Detail repair tool (double-click on the bottom panel): is it meant for users? (The web should not expose it
    without an admin right.)
12. Settings panel 2 hidden in Pro but shown in Ultra: confirm it is a quirk.
13. Stock Ledger is a Pro menu but the web tiers its page Basic (it is shared with a Basic report): decide which tier
    the web route keeps.

Not verified here: .rpt layouts (binary), exact DHRN_* and AD_* schemas, BOOK_DETL accounts behind "book account",
whether the F2 chord is live in Basic/Ultra (the handler allows them, the menu item is hidden), the "999" DHRN_DATA
rebuild, and `Ac_Rojmel` / `Ac_Tax` details for Consi Purc.

## 7. Suggested build order for the web

1. **Edition switches in existing Lite screens** (small, affects every Pro shop): the sale / hallmark sale / sale order
   Scheme Amt cell opening Memb Adjust in U/P and above; Item Master "Tag Oth Detail"; purchase bill-image panel;
   the Settings panel rule. Needs item 3's adjust endpoint for the sale hook.
2. **Analysis reports** (S/M each, read-only, routes exist): certify Last Visit, Stock Ledger, Party InOut, Stock Move,
   Delete Data, Order Zoom against the desktop; settle the tier of Stock Ledger and the Order Zoom meaning.
3. **Scheme** (M overall): member master list/edit, multi-member Memb Entry with reopen/edit/delete/print, Memb
   Opening, Memb Adjust reopen/print and the sale link, then Scheme Ledger / Scheme Report modes / Monthly Report.
4. **Dhiran pledge half** (L): finish Dhrn Issue / Intrest Rec / Dhrn Rec to the interest and posting rules above,
   the DHRN_DATA-equivalent ledger, prints; then Intrest All / Dhrn Due as separate modes; Dhiran Report hub; saved
   Dhrn Os Letter.
5. **Loan half** (M once 4 exists): **Loan Intrest (missing)**, then certify Loan Received / Loan Issue / Intrest Isu
   All / Loan Report as the mirrored postings.
6. **Consignment** (L): own Consi Rec / Consi Isu pages (not the approval pages), then finish Consi Purc and Consi Report.
7. **Card Rec** (M): bill/loan selectors, commission rules, print.
8. **Menu Set / Window tiles** (S): editable tiles only if the web keeps a tile menu.
9. **Tag Detail** detail modes (M); its repair tool last, admin-only, if at all.
