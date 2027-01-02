# Standard edition: what it adds over Lite, and where the web stands

Lane EDN-S (Win(2)), 2 Jan 2027. Phase 1: a catalogue from the desktop source only. Nothing was run, no desktop
screen was opened, no desktop data was written.

Paths: desktop source is `unified/src/csharp_nextdm/DataCareNext/` (cited as `File.cs:line`); the web is `web/`.
The menu list is the lab copy's `MENU_DATA` (read-only query; the same rows as
`datacare-lab/findings/EDITION-MENUS.txt`) and, for comparison, the vendor menu backup the web was generated from
(`docs/handbook/menu-editions.json`, source `NextMain.BAK`). The web status comes from `docs/handbook/menu-catalog.jsonl`,
the generated `web/packages/core/src/editionTable.ts` and a look at the pages and modules named below.

How a menu opens a form (all editions): a ribbon button sets `DC_Main.MsMainBtn` and fills the side list from the
`MENU_DATA` rows of that button (`MDI_FORM.cs:11369-11372`); the slot of each side item is its `SM_MAIN_CODE`
(`MDI_FORM.cs:11417-11421`: SM_MAIN_CODE 35 goes to `SL35`, and so on), its caption is `SM_NAME` and its `Hint` is
`SM_MAIN_NAME`. Clicking it calls the tab's dispatcher with the `SM_MAIN_NAME` (`MDI_FORM.cs:6982-7020`):
`Company_Form` 7319, `Master_Form` 7501, `Transaction_Form` 7762, `ExtraTran_Form` 8177, `Other_Form` 8463,
`Report_Form` 8772, `Karigar_Form` 9053, `Jadtar_Form` 9572, `Mfg_Form` 9748. A voucher menu first asks for its book
with `DC_Main.CurBookHelp("<MAIN_BOOK>")` and opens nothing when the company has no such book; the form then branches
on that MAIN_BOOK (`FormMainBook`). Forms shared by several menus branch on the menu name (`MsUserRightForm` /
`CurMast` / `CurRpt`).

---

## 1. Summary for the owner

Standard = the Lite menus plus the menus marked `S` in `MENU_DATA` (`MDI_FORM.cs:11135-11143`: `SM_TYPE IN
('S','B','L')`). On the lab copy there are **71 `S` rows = 69 named menus + 2 blank separator rows** (Karigar 04, 09);
the lab copy has no `B` rows at all, so Standard adds exactly these 69. In plain words, Standard adds:

1. **Karigar (goldsmith job work), new ribbon button, 9 menus.** Give metal or goods to a karigar (Kr Issue), take
   finished goods back into stock with labour and wastage (Kr Received), send a design order (Kr Design Isu), and the
   repair cycle: customer hands in a repair, it goes to a karigar, comes back, goes back to the customer (4 menus),
   plus Kr Report and Reparing Rpt.
2. **Bullion trading, 4 menus + 1 report.** Rate Cut (fix a rate on metal), Sale Booking / Purc Booking (book a
   quantity at a rate, deliver later), Bul Sales (deliver against bookings), Bul Report. Three of them are hidden
   unless the installation has the bullion option (section 2).
3. **Angadia parcels (VP), 2 menus + 1 report.** Send goods by courier on "value payable" (Vp Parcel) and record the
   money when the courier pays (Vp Adjust); Vp Report.
4. **More vouchers in ExtraTran.** Labour Work (a bill for job work on the customer's own metal), Old Item Sales (sell
   old metal to a trader), Bill Wise Rec (receive against chosen bills), Other Expenses and Other Income.
5. **GST extra: E Invoice** (a GST e-invoice sale with the IRN data) and **Sl Quotation** (a sales quotation that
   posts nothing).
6. **Stock and tag tools.** Physical Stock (count), Counter Trfr (move tags between counters), Tag Transfer (move
   tags to another item), Tag Wt Change (change a tag's weight, with a money effect).
7. **Masters and settings.** Account Group, Trade Master (the trading / P&L / balance-sheet grouping), Setting,
   Setting Main, Year Select, Counter, Labour (party-wise labour and touch), Item Touch, Labour Update (bulk update).
8. **Reports.** Party Os, Final Reports (trial balance / P&L / balance sheet), Tag Estimate, Tag Image, Trading
   Report, Rojmel (day book), Sale Zoom, Purc Zoom, Old Stock, Stock With Fine, Item InOut, Address Print.
9. **Communication and utilities.** Reminder Entry, Whatsapp, Sms, Bank Reconcile; and three hidden utilities
   (Vch ReNumber, Data Export, Estimate Reset) that only appear with a key combination (section 2).
10. **Jadtar / manufacturing, 14 menus on the "Mfg" ribbon** (Metal Isu, Ghat Rec, Jadtar/Fitting/Chediya/Para
    Isu+Rec, JdtTag Entry, Jadtar Ledr, Jadtar Rpt). The ribbon button is hidden unless the installation has a
    manufacturing type set, so a plain Standard shop does not see them (section 2).

Toolbar: Standard shows the **Karigar** button (hidden in Lite, `MDI_FORM.cs:11157-11160`) and keeps **Scheme** and
**Dhiran** hidden (`MDI_FORM.cs:11139-11142`). Lite also hides the shortcut items **F10 Reminder**, **F11 Rojmel**,
the **Home** button and a separator (`MDI_FORM.cs:11166-11172`); Standard shows them. Home opens the reminder list
`RP_REMINDER` (`MDI_FORM.cs:14185`); F11 Rojmel and Ctrl+F12 Tag Estimate open only outside Lite
(`MDI_FORM.cs:14052`, `:14162`).

Lite screens that behave differently in Standard (section 4, what counts most for the web): Purchase and Wholesale
Sales fill the party's touch and wastage from `TOUCH_MAST`; the sale no longer posts the scheme legs 19/20; the Sales
party help includes group 15; the GST report gets its section zoom, CSV, GSTR-1, Print and Save; the Ledger Report
gets "Time Wise"; User Create shows the rights grid; the company-code limit of Lite goes.

---

## 2. Toolbar, side-list gating and per-installation switches (MDI_FORM)

What decides whether an `S` menu is actually visible in a Standard install, from `MDI_FORM.cs`:

| What | Effect | Where |
|---|---|---|
| Edition filter | `S`, `B`, `L` rows with `SM_VIEW = 'Y'` | `MDI_FORM.cs:11135-11138` |
| Karigar ribbon | shown (Lite hides `BtnKrgr`, `Sp4`, `Sp5`) | `MDI_FORM.cs:11157-11160` |
| Scheme / Dhiran ribbon | hidden in Standard (and in Basic, Lite) | `MDI_FORM.cs:11139-11142` |
| Mfg ribbon (`BtnMfg`) | captioned "Jadtar" when the manufacturing type is `J`, "Mfg" when `M`, **hidden otherwise** | `MDI_FORM.cs:11081-11101` |
| Mfg ribbon target | `J` → `MsMainBtn = "Jadtar"`, `M` → `"Mfg"` | `MDI_FORM.cs:10839-10858` |
| Manufacturing type | a per-installation setting, not an edition | `MS_OPNCOMP.cs:48527` onward (`MfgType()`) |
| Bullion switch off (`MsBulProcess = "N"`) | hides Transaction slots 17-20 (non-UAE) | `MDI_FORM.cs:11639-11655` |
| Bullion switch | per installation, always on in Enterprise | `MS_OPNCOMP.cs:48486-48524` (`BulPorcess()`) |
| Single location (`LcMenuOpen = "N"`) | hides Transaction slots 15, 16, 20 and ExtraTran 15, 16 | `MDI_FORM.cs:11211-11220`, `:11663-11693` |
| WhatsApp not registered (`MsWhatsAppOpen = "N"`) | hides Other slot 20 (Whatsapp) | `MDI_FORM.cs:11703-11706`, `Ac_Image.cs:727-745` |
| Data Export (slot 34) | always hidden; **Ctrl+B** shows it | `MDI_FORM.cs:11715-11718`, `:12447-12450` |
| Estimate Reset (slot 35) | always hidden; **Ctrl+O** shows it when `MsEstmateReset = "Y"` | `MDI_FORM.cs:11711-11714`, `:12438-12441` |
| Vch ReNumber (Other slot 25) | always hidden; **Ctrl+O** shows it | `MDI_FORM.cs:11719-11722`, `:12442-12445` |
| "Extra" group under Report and Other | header shown outside Lite/Basic | `MDI_FORM.cs:10763-10767`, `:10796-10800` |
| "Extra" group content | filled from the `More` rows (`MDI_FORM.cs:14422`), all `E` on the lab copy — so the header is probably empty in Standard (not verified) | |
| "Pro" group (`SLMain3`) | hidden in Standard | `MDI_FORM.cs:11177-11180` |
| Analysis footer group (`SLMain6`) | hidden for L/B/S/P | `MDI_FORM.cs:14290-14293` |
| F2 / Ctrl Order Zoom | not in Lite or Standard | `MDI_FORM.cs:14658` |
| Multi-location promotes Stock Out/In, Amt Out/In to `S` | saving a second location rewrites their `SM_TYPE` to `S` | `MS_LOCT.cs:3576-3579` |

### Slot collision on the lab copy (LAB-SETUP)

The slot numbers above are hard-coded, so they only fit the menu layout the code was written for. On the **vendor
backup** the Transaction codes are 17 Sale Booking, 18 Purc Booking, 19 Bul Sales, 20 Bul LcBook, 21 E Invoice, 22 E
CrntNote, 24 Sl Quotation, 25 Pr Quotation, 26 Wh Quotation, 27 Wh Sl Return — slots 17-20 are exactly the bullion
group, and slot 20 (Bul LcBook, a location booking) is the one the single-location rule hides. On the **lab copy** the
codes are 17 Sale Booking, 18 Purc Booking, 19 Bul Sales, **20 E Invoice**, 21 Sl Quotation, and Bul LcBook, E
CrntNote, Pr Quotation, Wh Quotation and Wh Sl Return have no row at all. So on the lab desktop **E Invoice will be
hidden** in a single-location or non-bullion Standard company, and the five missing menus cannot appear. This is a
lab-setup difference (older `MENU_DATA`), not Standard behaviour; do not copy it to the web.

### Count

Of the 69 named `S` menus, a plain Standard company (single location, no bullion switch, no manufacturing type)
shows about 48 directly: minus 14 Mfg (ribbon hidden), minus Sale Booking, Purc Booking, Bul Sales (bullion switch),
minus E Invoice (slot 20, lab only), minus Vch ReNumber, Data Export, Estimate Reset (key combinations), and Whatsapp
only when WhatsApp is registered.

### Lab copy against the vendor backup

- 29 of the 69 menus are `B` (Basic) in the vendor backup and `S` in the lab copy (Account Group, Setting, Trade
  Master, Year Select, Labour Work, Other Expenses, Other Income, Kr Design Isu, Kr Issue, Kr Received, Kr Report,
  Counter, Item Touch, Counter Trfr, Physical Stock, Reminder Entry, Tag Transfer, Tag Wt Change, Whatsapp, Address
  Print, Item InOut, Party Os, Rojmel, Trading Report, E Invoice, Rate Cut, Sl Quotation, Tag Estimate, E CrntNote).
  For Standard this changes nothing (Standard includes `B`); it matters for a Basic web plan, where the web table
  follows the backup.
- Backup-only `S` menus (no lab row): Bul LcBook, Pr Quotation, Wh Quotation, Wh Sl Return, and the Mfg set Mfg Mast,
  Lot IsuRec, Mfg Ledger, Mfg InOut (plus E CrntNote as `B`). They are listed in table 3b so the catalogue is complete.
- The Mfg ribbon rows differ completely: the lab copy has the 14 Jadtar menus under `BTN_NAME = 'Mfg'`; the backup has
  Mfg Mast / Lot IsuRec / Mfg Ledger / Mfg InOut. The Mfg rows are rewritten on site by the Mfg Mast form
  (`MS_MFG_MAST.cs:1202-1230`, and it deletes them at `:1650`), so they are per-installation configuration.
- Open point: with type `J` the ribbon filters `BTN_NAME = 'Jadtar'` (`MDI_FORM.cs:10852`, `:11372`) but the lab rows
  say `'Mfg'`; with type `M` they dispatch to `Mfg_Form`, which has no case for Jadtar Isu, Fitting, Chediya, Para,
  JdtTag Entry, Jadtar Ledr or Jadtar Rpt (checked: no match in `MDI_FORM.cs:9748-10662`). So on the lab copy none
  of the 14 Jadtar menus can open whatever the type. Not verified on screen.

---

## 3. The catalogue, one row per menu

Columns: Tab | Menu (SM_NAME) | SM_CODE | Form (dispatch line; form size) | What it does | Main tables written (read)
| Prints (.RPT, from the form's `\Report\...RPT` paths) | Switches | Web (from `menu-catalog.jsonl` status + route) |
Size. Tables are the distinct `INSERT/UPDATE/DELETE` targets found in the form (helpers named where posting goes
through `Ac_Ledr` / `Ac_Stock`); a dash means none found. "Switches" lists only what was obvious; per-form `CO_SET`
keys were **not** extracted.

### 3a. The 69 `S` menus of the lab copy

**Company (5)**

| Tab | Menu | Code | Form | What it does | Tables | Prints | Switches | Web | Size |
|---|---|---|---|---|---|---|---|---|---|
| Company | Account Group | 06 | `MS_AC_GROUP` (7398; 2055 l.) | account-group tree and book-account links | AC_GROUP, BOOK_IDTL | — | Enterprise-only fields `MS_AC_GROUP.cs:1416-1481` | PARTIAL `/masters/ac-groups` (generic master) | S |
| Company | Trade Master | 07 | `MS_TRADE` (7408; 1434 l.) | the balance/trading grouping (BAL_GR) the final reports use | BAL_GR | — | — | PARTIAL `/masters/trade` | S |
| Company | Setting | 08 | `UT_SETTING` (7418; 5148 l.) | company settings and grid columns | CO_SET, CO_SET_NEW, COL_MAST | — | — | PARTIAL `/settings` (`company/settings` page) | M |
| Company | Setting Main | 09 | `UT_SETTING_MAIN` (7428; 9495 l.) | main switches; also toggles the Lot Opening menu | CO_SET, CO_SET_NEW, MENU_DATA (`UT_SETTING_MAIN.cs:9423-9427`) | — | panel 2 hidden for L/S/P `:8664-8667` | PARTIAL `/settings` | M |
| Company | Year Select | 15 | `MS_OPNCOMP` dialog (7473) | change company/year; refuses with other forms open | (context) | — | — | PARTIAL `/select` | S |

**Master (3)**

| Tab | Menu | Code | Form | What it does | Tables | Prints | Switches | Web | Size |
|---|---|---|---|---|---|---|---|---|---|
| Master | Counter | 16 | `MS_PRODUCT` in Counter mode (7638) | counters (display tables) for tags | TABLE_MAST (`MS_PRODUCT.cs:2100-2104`) | — | — | PARTIAL `/masters/counters` | S |
| Master | Labour | 17 | `MS_AUTO_ITEM` "Labour" (7648) | party-wise labour/touch per item | TOUCH_MAST (`MS_AUTO_ITEM.cs:2200-2220`, `:2537`) | — | — | PARTIAL, mapped to `/masters/labour-update`; note web `/masters/labour` is tiered `E` | M |
| Master | Item Touch | 18 | `MS_AUTO_ITEM` "Item Touch" (7658) | item touch / wastage grid | TOUCH_MAST, ITEM_MAST (`:2221`, `:2461`) | — | — | PARTIAL `/masters/touch` (generic CRUD, no matrix) | M |

**Transaction (6)**

| Tab | Menu | Code | Form | What it does | Tables | Prints | Switches | Web | Size |
|---|---|---|---|---|---|---|---|---|---|
| Transaction | Rate Cut | 14 | `TR_WH_SALE`, book RATE CUT (8019; 17935 l.) | fix a rate on metal (wholesale family) | RATE_CUT_DATA/ISU/REC/ISU_REC, AC_DATA (`Wh_Sales_Ledr`), MAIN_STOCK (`Wh_Sale_Stk`), TOUCH_MAST | RateCutBill | — | PARTIAL `/txn/rate-cut` | L |
| Transaction | Sale Booking | 17 | `TR_BUL_BOOKING`, BUL SALE (8077; 3714 l.) | book a sale quantity at a rate | BUL_DATA | BullBookBill | bullion switch (slot 17) | PARTIAL `/txn/bullion` (create-only, modes shared) | M |
| Transaction | Purc Booking | 18 | `TR_BUL_BOOKING`, BUL PURC (8089) | book a purchase quantity | BUL_DATA | BullBookBill | bullion switch (slot 18) | PARTIAL `/txn/bullion` | M |
| Transaction | Bul Sales | 19 | `TR_BUL_SALE`, BUL WH SALE (8113; 11274 l.) | deliver against bookings | RATE_CUT_*, BUL_DATA.ADJ_WT, AC_DATA, TAX_DATA, MAIN_STOCK, TOUCH_MAST | WhSalesBill, WhSalesImage, RateCutBill, RateCutItmBill, WhHuidPrint | bullion switch (slot 19) | PARTIAL `/txn/bullion-sale` | L |
| Transaction | E Invoice | 20 | `TR_SL_EBILL`, E INVOICE (7849; 9621 l.) | GST e-invoice sale | SL_DATA/DETL/IDTL, E_DATA, TAX_DATA, AC_DATA (`EInvoice_Ledr`), MAIN_STOCK (`EInvoice_Stk`) | EInvoice, SalesBillA4Gst | slot 20: hidden on the lab copy for single location / no bullion (section 2) | PARTIAL `/txn/e-invoice` | L |
| Transaction | Sl Quotation | 21 | `TR_SALE`, SL QUOT (8125; 21339 l.) | sales quotation | SL_* with the SL QUOT book; skips cash-limit and PAN checks (`TR_SALE.cs:14811`, `:14944`, `:15562`) | SalesQuotation | — | PARTIAL `/txn/sales-quotation` | M |

**ExtraTran (7)**

| Tab | Menu | Code | Form | What it does | Tables | Prints | Switches | Web | Size |
|---|---|---|---|---|---|---|---|---|---|
| ExtraTran | Labour Work | 03 | `TR_SALE_LBR`, LABOUR WORK (8231; 11942 l.) | job-work bill on customer metal | LBR_DATA, LBR_ISU_DETL/IDTL, LBR_REC_DETL, AC_DATA (`Labour_Ledr`), MAIN_STOCK (`Labour_Stk`), TAX_DATA, BILL_OS_DATA, TOUCH_MAST | LabourBillGst, LabourWorkVch | TOUCH_MAST default outside Lite `TR_SALE_LBR.cs:7435` | PARTIAL `/txn/labour-sale` (create/list/delete) | L |
| ExtraTran | Old Item Sales | 05 | `TR_PURC`, OLD ITEM SALES (8243; 16414 l.) | sell old metal to a trader | KR/PR family rows, AC_DATA (`OldSale_Ledr`), MAIN_STOCK (`OldSale_Stock`) | OldItmSaleVch | — | PARTIAL `/txn/old-item-sales` | M |
| ExtraTran | Bill Wise Rec | 06 | `TR_BILL_TO`, BILL REC (8255; 5782 l.) | receipt against chosen bills, with old metal | CASH_DATA, BILL_OS_DATA, SL_PR_DETL, AC_DATA (`Bill_to_Bill_Ledr`), MAIN_STOCK (`Bill_to_Bill_Stk`) | BillRecVch, SalesBillOs, SaleOrnaIsu | — | PARTIAL `/txn/bill-to-bill` | M |
| ExtraTran | Other Expenses | 07 | `TR_OTH_PURC`, OTH EXP (8279; 5280 l.) | expense bill with GST | PAY_DATA, PAY_DETL, TAX_DATA, AC_DATA (`Oth_Purc_Ledr`) | PaymentVch, OthExpUae | — | PARTIAL `/txn/other-purchase` | M |
| ExtraTran | Other Income | 08 | `TR_OTH_PURC`, OTH INC (8291) | income bill with GST | same as above | same | — | PARTIAL `/txn/other-income` | S (shares form) |
| ExtraTran | Vp Parcel | 12 | `TR_VP`, VP PARCEL (8303; 7172 l.) | goods sent by angadia on value payable | RATE_CUT_DATA/ISU/ISU_REC, SL_IDTL, AC_DATA (`VP_Ledr`), MAIN_STOCK (`Wh_Sale_Stk`) | VpParcelBill | — | PARTIAL `/txn/vp-parcel` | L |
| ExtraTran | Vp Adjust | 13 | `TR_VP_ADJ`, VP REC (8315; 3177 l.) | money received from the angadia | VP_ADJ_DATA, RATE_CUT_DATA.VP_ADJ_AMT, AC_DATA (`VpAdj_Ledr`) | VpAdjustBill | — | PARTIAL `/txn/vp-adjustment` | M |

**Other (13)**

| Tab | Menu | Code | Form | What it does | Tables | Prints | Switches | Web | Size |
|---|---|---|---|---|---|---|---|---|---|
| Other | Reminder Entry | 07 | `UT_REMINDER`, REM ENTRY (8547; 2611 l.) | reminders (shown by Home / F10) | REM_DATA | ReminderVch | — | PARTIAL `/utilities/reminder-entry` | S |
| Other | Physical Stock | 08 | `TR_PHYSTK`, PHY STOCK (8559; 4474 l.) | tag count | BAR_CAN_DATA, BAR_CAN_DETL (no stock rows) | DiamondSf | — | PARTIAL `/txn/physical-stock` | M |
| Other | Tag Transfer | 09 | `TR_TAG_CAN`, TAG TRFR (8570; 5987 l.) | move tags to another item | BAR_CAN_DATA/DETL/IDTL (TRFR_IT_CODE `TR_TAG_CAN.cs:5146-5149`), MAIN_STOCK (`Tag_Can_Stk`) | TagCanBill | — | PARTIAL `/txn/tag-transfer` | M |
| Other | Tag Wt Change | 16 | `TR_TAG_WT_DIFF`, TAG WT CHANGE (8604; 10419 l.) | change a tag's weight, with labour/amount | LBR_DATA family, BAR_DETL, AC_DATA (`Tag_Wt_Diff_Ledr`), MAIN_STOCK (`Tag_Wt_Diff_Stk`) | TagWtChangeVch | — | CONTAINED `/txn/tag-weight-diff` (mutation blocked) | L |
| Other | Whatsapp | 20 | `UT_WAPP_WITH_API` (8659; 5422 l.) | bulk WhatsApp messages | MSG_MAST, LEDR_AC_DATA (work), APP_CHATMESSAGES, WEBHOOKINBOX | — | WhatsApp registration `MDI_FORM.cs:11703` | PARTIAL `/integrations` (generic notify) | M |
| Other | Sms | 21 | `UT_SMS` (8696; 4782 l.) | bulk SMS | MSG_MAST, LEDR_AC_DATA (work) | — | — | PARTIAL `/integrations` | M |
| Other | Labour Update | 22 | `MS_AUTO_ITEM` "Labour Update" (8706) | bulk update of item MRP / rate / labour | ITEM_MAST (`MS_AUTO_ITEM.cs:1428`, `:2313-2330`) | — | — | PARTIAL `/masters/labour-update` | S |
| Other | Counter Trfr | 23 | `TR_PHYSTK`, COUNTER TRFR (8716) | move tags between counters | BAR_CAN_*; updates BAR_DETL/APR_DETL.TBL_CODE (`TR_PHYSTK.cs:3644-3660`) | — | stock rows only for a per-installation branch `:3646-3653` | PARTIAL `/txn/counter-transfer` | S |
| Other | Bank Reconcile | 24 | `UT_BANK` (8728; 2287 l.) | bank clearing dates | AC_DATA.CLR_DATE (`UT_BANK.cs:1752-1759`) | BankAdj | — | PARTIAL `/txn/bank-recon` | S |
| Other | Vch ReNumber | 25 | `UT_VCH_RE_NUMBR` (8738; 4386 l.) | renumber vouchers | SL/PR/BAR/CASH/RATE_CUT families, BILL_OS_DATA | — | hidden, Ctrl+O | PARTIAL `/utilities/voucher-renumber` | M |
| Other | Data Export | 34 | `UT_EXPORT` (8758; 8033 l.) | export data to another database | almost every voucher table, CO_SET | — | hidden, Ctrl+B | PARTIAL `/utilities/data-export` | L |
| Other | Estimate Reset | 35 | `UT_IMPORT` (8748; 14466 l.) | reset estimate data | many voucher tables | — | hidden, Ctrl+O + `MsEstmateReset` | PARTIAL `/utilities/estimate-reset` | M |

**Report (15)**

| Tab | Menu | Code | Form | What it does | Reads | Prints | Switches | Web | Size |
|---|---|---|---|---|---|---|---|---|---|
| Report | Party Os | 10 | `RP_OS` (8879; 5584 l.) | party outstanding, interest, bill-wise | AC_DATA via LEDR_AC_DATA (work table) | AcCrList, AcDrList, AcFineGold, AcFineSilver, AcGroupRpt, AcLedgerSelected, AcOsArea, AcOsWithAdd, AcSumm, AcWithWt, BillWiseOs, GoldInterest, MainAcSumm, PartyInterest, PartyIntSumm | — | REPORT `/reports/outstanding` (generic, modes missing) | L |
| Report | Final Reports | 11 | `RP_BALANCE` (8889; 2710 l.) | trial balance, P&L, balance sheet | AC_DATA, BAL_GR, LEDR_AC_DATA | BalanceHz, ProfitLossHz, TRialBalhz | — | REPORT `/reports/final-reports`, `/profit-loss`, `/balance-sheet`, `/trial-balance` | M |
| Report | Tag Estimate | 12 | `RP_TAG_ESTMATE` (8899; 7024 l.) — menu name "Tag Estmate" (`Ac_Image.cs:8456` renames the caption) | tag stock valued as an estimate | TAG_STOCK_PRINT (work), TAG_IMAGE_DATA | TagStkRpt, TagStkSummRpt | — | REPORT `/reports/tag-estimate` (not in navigation) | M |
| Report | Tag Image | 13 | `RP_TAG_IMAGE` (8909; 6002 l.) | tag images gallery | TAG_IMAGE_DATA | — | — | REPORT via `/reports/tag-stock` image panel | S |
| Report | Trading Report | 15 | `RP_TRADING` (8929; 3321 l.) | trading account | AC_DATA, AC_MAST, BOOK_DATA, MAIN_STOCK | AcLedger | — | REPORT `/reports/trading-report` | M |
| Report | Bul Report | 17 | `RP_ALL` "Bul Report" (8949; 12528 l.) | bookings and adjustments | BUL_DATA, RATE_CUT_* | BulCustBooking, BulCustAdjust | — | REPORT `/reports/bullion-report` | S |
| Report | Rojmel | 21 | `RP_ROJMEL` (8959; 5856 l.) | day book (cash, item, gold/silver) | ROJ_MEL_DATA, ROJMEL_BAL | RojMel, RojMelCash, RojMelCrDr, RojMelEstmat, RojMelGr, RojMelItem, RojMelJmaUdhar | — | REPORT `/reports/rojmel` (core rows only) | L |
| Report | Sale Zoom | 22 | `RP_SLPR_ZOOM` "Sale Zoom" (8979; 7077 l.) | drill-down of sales | SL_DATA, SL_DETL, BOOK_DATA | — (grid print) | — | REPORT `/reports/sales-register` (no drill-down) | M |
| Report | Purc Zoom | 23 | `RP_SLPR_ZOOM` "Purc Zoom" (8989) | drill-down of purchases | PR family | — | — | REPORT `/reports/purchase-register` | S (shares form) |
| Report | Old Stock | 24 | `RP_SLPR_ZOOM` "Old Stock" (8999; `RP_SLPR_ZOOM.cs:4729`) | old-metal stock by month | SL_PR_DETL etc. | — | — | REPORT `/reports/old-stock` | S |
| Report | Stock With Fine | 25 | `RP_STOCK_FINE` (8969; 4039 l.) | stock with fine weight, open touch, profit | MAIN_STOCK, ITEM_MAST, GROUP_MAST, BAL_GR | — | — | REPORT `/reports/stock-valuation` | M |
| Report | Item InOut | 26 | `RP_ALL` "Item InOut" (9009; `RP_ALL.cs:6662-6669`) | item in/out by book | MAIN_STOCK | ItemInOutSumm, ItemInword | — | REPORT `/reports/item-stock-ledger` (one mode) | M |
| Report | Address Print | 28 | `RP_ADDRESS` (9029; 3912 l.) | address labels / phone list | TEMP_ADD (work), AC_MAST | TempAdd2, TempAdd3, TempPhone | — | REPORT `/reports/address-print` | S |
| Report | Vp Report | 29 | `RP_ALL` "Vp Report" (9039; `RP_ALL.cs:6691-6697`) | VP parcels pending / adjusted | RATE_CUT_DATA, VP_ADJ_DATA | VpIsuRpt, AngdiyaIsuRpt | — | REPORT `/reports/vp-report` | S |

**Karigar (9 + 2 separators)**

| Tab | Menu | Code | Form | What it does | Tables | Prints | Switches | Web | Size |
|---|---|---|---|---|---|---|---|---|---|
| Karigar | Kr Issue | 01 | `TR_KR_ISU`, KARIGAR ISSUE (9059; 6990 l.) | issue metal / goods to a karigar | KR_DATA family, BAR_DETL, MFG_ISU_REC, AC_DATA (`Kr_Isu_Ledr`), MAIN_STOCK (`Kr_Isu_Stk`) | KrIsuBill, KrIsuBillGst, MtlIsu | — | PARTIAL `/txn/karigar-issue` | L |
| Karigar | Kr Received | 02 | `TR_PURC`, KARIGAR RECEIPT (9071) | receive goods from karigar into stock, tags | KR_DATA family, BAR_DATA/DETL/IDTL, AC_DATA (`Kr_Rec_Ledr`), TAX_DATA (`Kr_Rec_GST`), MAIN_STOCK (`Kr_Rec_Stk`), lots (`PrKr_Lot`) | KrRecVch, KrRecVchGst | — | PARTIAL `/txn/karigar-receive` | L |
| Karigar | Kr Design Isu | 03 | `TR_APR_ISU`, KARIGAR ORDER (9083; 8290 l.) | design order to a karigar | APR_DATA/DETL/IDTL, IMAGE_DATA (no AC_DATA, no stock) | KrDesignIsuVch | — | PARTIAL `/txn/mfg-order-issue` (web writes MFG rows, desktop APR rows) | M |
| Karigar | (blank) | 04 | separator | | | | | | |
| Karigar | Cust Repar Rec | 05 | `TR_REP_REC`, CUSTREP RECEIPT (9095; 6553 l.) | customer hands in a repair | REP_DATA, REP_DETL, AC_DATA (`Rep_CustRec_KrIsu_Ledr`), TAX_DATA | ReparingRec | — | PARTIAL `/txn/repair-receipt` | M |
| Karigar | Kr Repar Isu | 06 | `TR_REP_REC`, KRREP ISSUE (9107) | repair goes to a karigar | same, `Rep_CustRec_KrIsu_Ledr` | (same form) | — | PARTIAL `/txn/repair-karigar-issue` | S (shares form) |
| Karigar | Kr Repar Rec | 07 | `TR_REP_REC`, KRREP RECEIPT (9119) | repair back from the karigar, labour | same, `Rep_KrRec_CustIsu_Ledr` | ReparingKrRec | — | PARTIAL `/txn/repair-karigar-receipt` | S |
| Karigar | Cust Repar Isu | 08 | `TR_REP_REC`, CUSTREP ISSUE (9131) | repair delivered to the customer, charge | same, `Rep_KrRec_CustIsu_Ledr` | ReparingCustIsu | — | PARTIAL `/txn/repair-customer-issue` | S |
| Karigar | (blank) | 09 | separator | | | | | | |
| Karigar | Kr Report | 10 | `RP_ALL` "Kr Report" (9143; `RP_ALL.cs:6670-6682`) | karigar issue / receipt | KR_DATA family | KrIsuReport, KrRecReport | — | REPORT `/reports/karigar-report` | S |
| Karigar | Reparing Rpt | 11 | `RP_ALL` "Reparing Rpt" (9153; `RP_ALL.cs:6683-6690`) | repair stages, pending | REP_DATA/DETL | CustRepRec, CustRepIsu, KrRepRec | — | REPORT `/reports/repair-report` | S |

**Mfg ribbon, Jadtar set (14) — only when the manufacturing type is `J`; none of it is in the web catalogue**

| Tab | Menu | Code | Form | What it does | Tables | Prints | Web | Size |
|---|---|---|---|---|---|---|---|---|
| Mfg | Metal Isu | 02 | `TR_KR_ISU`, KARIGAR ISSUE (`Jadtar_Form` 9602) | metal to the karigar | as Kr Issue | MtlIsu | MISSING | (reuse Kr Issue) |
| Mfg | Ghat Rec | 03 | `TR_JDT_REC`, GHAT REC (9614; 8379 l.) | cast piece back; marks the design order received (`TR_JDT_REC.cs:6337-6340`) | MFG_DATA/DETL/IDTL, APR_DETL.ISU_REC, AC_DATA (`Jdt_Rec_Ledr`), MAIN_STOCK (`Jdt_Stk`), TAG_PRINT_DATA | GhatTagPrnt, JdtVch | MISSING | L (form) |
| Mfg | Jadtar Isu / Jadtar Rec | 10 / 11 | `TR_JDT_REC`, JDTR ISU / JDTR REC (9623 / 9632) | stone-setting (jadtar) issue / receipt | as Ghat Rec | JdtVch | MISSING | shares form |
| Mfg | Fitting Isu / Fitting Rec | 12 / 13 | `TR_JDT_REC`, FTNG ISU / FTNG REC (9641 / 9650) | fitting stage | as Ghat Rec | JdtVch | MISSING | shares form |
| Mfg | Chediya Isu / Chediya Rec | 14 / 15 | `TR_JDT_REC`, CHEDIYA ISU / REC (9659 / 9668) | chediya stage | as Ghat Rec | JdtVch | MISSING | shares form |
| Mfg | Para Isu / Para Rec | 16 / 17 | `TR_JDT_REC`, PARA ISU / REC (9677 / 9686) | para stage | as Ghat Rec | JdtVch | MISSING | shares form |
| Mfg | JdtTag Entry | 20 | `TR_TAG_OPBL`, JDTR TAG (9695; 14425 l.) | tag the finished pieces | BAR_DATA/DETL/IDTL, MFG_DETL, MAIN_STOCK (`Tag_Opbl_Stk`) | TagReNumberVch | MISSING (the Lite tag-opening page is the nearest) | M |
| Mfg | Jadtar Ledr | 21 | `RP_JDTR_ZOOM` (9704; 3228 l.) | karigar stage ledger | MFG_DETL | — | MISSING | M |
| Mfg | Jadtar Rpt | 22 | `RP_MFG` (9714; 2016 l.) | issue / receipt / in-out | MFG family | JadtarIssue, JadtarRec, JadtarInOut, JdtProcessRec | MISSING | S |

(Mfg `Melting Work`, code 01, is an `S` row with `SM_VIEW = 'N'` on the lab copy, so it is not shown.)

### 3b. Backup-only `S`/`B` menus (no lab row) — for completeness

| Tab | Menu | Form (dispatch) | What it does | Web | Size |
|---|---|---|---|---|---|
| Transaction | Bul LcBook | `TR_BUL_BOOKING`, BUL LC SALE (8101) | booking for another location (slot 20, hidden for single location) | PARTIAL `/txn/bullion` | M (shares form) |
| Transaction | E CrntNote (`B`) | `TR_SL_EBILL` (7861) | e-invoice credit note | PARTIAL `/txn/e-crnt-note` | M |
| Transaction | Pr Quotation | `TR_PURC`, PR QUOT (8137) | purchase quotation, PurcQuot.RPT | PARTIAL `/txn/purchase-quotation` | S |
| Transaction | Wh Quotation | `TR_WH_SALE`, Wh QUOT (8149) | wholesale quotation, WhQuotation.RPT | PARTIAL `/txn/wholesale-quotation` | S |
| Transaction | Wh Sl Return | `TR_WH_SALE_RTN`, WH RTN (8161; 9587 l.) | wholesale return: `Wh_Sales_Rtn_Ledr`, `Wh_Sale_Rtn_Stk` (`TR_WH_SALE_RTN.cs:7748-7751`), WhSalesRtnBill.RPT | PARTIAL `/txn/wholesale-sale-return` | L |
| Mfg | Mfg Mast | `MS_MFG_MAST` (9813 / 10588) | defines the process stages and rewrites the Mfg menu rows | PARTIAL `/masters/mfg` | M |
| Mfg | Lot IsuRec, Mfg InOut | `RP_MFG_ZOOM` (9823, 9843) | lot / stage reports | REPORT `/reports/mfg-lot-isurec`, `/reports/mfg-inout` | M |
| Mfg | Mfg Ledger | `RP_MFG_LEDR` (9833) or `RP_LEDR` (10608) | stage ledger, MfgLedger.RPT | REPORT `/reports/mfg-ledger` | M |

---

## 4. Groups and their flows

Posting helpers: every voucher deletes its own `AC_DATA`, `ROJ_MEL_DATA`, `TAX_DATA`, `MAIN_STOCK` rows and rebuilds
them from its saved tables with `Ac_Ledr.*`, `Ac_Rojmel.*`, `Ac_Tax.*`, `Ac_Stock.*`, so "what it posts" is the
helper.

### 4.1 Karigar job work

- **Kr Issue** (`TR_KR_ISU`, book KARIGAR ISSUE, `MDI_FORM.cs:9059`). Save: `Kr_Isu_Ledr` when the book is KARIGAR
  ISSUE or MTL ISU, else `Purc_Rtn_Ledr` (the same form is the Lite Purchase Return) (`TR_KR_ISU.cs:5181-5191`).
  `Kr_Isu_Ledr` builds 11 AC_DATA legs from KR_DATA (party, bank, card, …; `Ac_Ledr.cs:852-880`). Stock:
  `Kr_Isu_Stk` writes MAIN_STOCK with sign `-` for KARIGAR ISSUE / MTL ISU (`Ac_Stock.cs:180-189`), plus diamond
  rows `Dm_KrIsu_Detl` (`TR_KR_ISU.cs:5221-5222`).
- **Kr Received** (`TR_PURC`, book KARIGAR RECEIPT). Save branches on the book (`TR_PURC.cs:13222-13278`):
  `Kr_Rec_Ledr` (20 legs from KR_DATA, `Ac_Ledr.cs:881-927`), `Kr_Rec_Rojmel`, `Kr_Rec_GST`, `Kr_Rec_Stk` (`+`,
  `Ac_Stock.cs:190-201`), `Dm_KrRec_Detl`, then `PrKr_Lot`. Tags are created here (BAR_*).
- **Kr Design Isu** (`TR_APR_ISU`, book KARIGAR ORDER). Writes only APR_DATA/DETL/IDTL and images; the form's stock
  calls cover CON REC / CON ISU / APR RTN / APR ISU only (`TR_APR_ISU.cs:6395-6427`), so no stock and no ledger.
  In the Jadtar flow **Ghat Rec** marks these order lines received (`TR_JDT_REC.cs:6337-6340`).
- **Repairs** (`TR_REP_REC`, four books). CUSTREP RECEIPT and KRREP ISSUE post `Rep_CustRec_KrIsu_Ledr` (6 legs from
  REP_DATA, `Ac_Ledr.cs:1654-1669`); KRREP RECEIPT and CUSTREP ISSUE post `Rep_KrRec_CustIsu_Ledr` (17 legs from
  REP_DATA/REP_DETL, `Ac_Ledr.cs:1670-1710`) (`TR_REP_REC.cs:4859-4900`). No `Ac_Stock` call in the form: repairs
  do not touch stock.
- **Reports**: Kr Report and Reparing Rpt are one `RP_ALL` panel (`PnlKr`) with different buttons shown
  (`RP_ALL.cs:6670-6690`).

### 4.2 Jadtar / manufacturing (only with manufacturing type `J`)

Metal Isu (`TR_KR_ISU`, as Kr Issue) → Ghat Rec → Jadtar / Fitting / Chediya / Para issue and receipt, all one form
`TR_JDT_REC` branching on its book (`MDI_FORM.cs:9614-9694`). Save: `Jdt_Rec_Ledr` (18 legs from MFG_DATA,
`Ac_Ledr.cs:1873-1918`), `Jdt_Rec_Rojmel`, MFG_DETL.REP_ADJ marking, `Jdt_Stk` (`TR_JDT_REC.cs:6337-6358`).
`Jdt_Stk` writes MAIN_STOCK only for FTNG ISU, CHEDIYA ISU, FTNG REC, CHEDIYA REC and PARA REC
(`Ac_Stock.cs:384-393`) — the other stages move no stock (not verified beyond that filter). JdtTag Entry tags the
pieces with `TR_TAG_OPBL` (`Tag_Opbl_Stk`, `TagGen_Lot`, `TR_TAG_OPBL.cs:11120-11126`). Reports: Jadtar Ledr
(`RP_JDTR_ZOOM`, reads MFG_DETL) and Jadtar Rpt (`RP_MFG`).

The "M" manufacturing type is a different, larger family (`Mfg_Form`, `MDI_FORM.cs:9748-10662`: Melting, Casting,
Ghat, Filling, Pre Polish, Nakshi, Mino, Setting, Assemble, Polish, lot and order variants). The web already has
part of it (`/txn/mfg-issue`, `/txn/mfg-receive`, `/txn/mfg-lot-*`, `/masters/mfg`), tiered `S`.

### 4.3 Bullion

Sale Booking / Purc Booking (`TR_BUL_BOOKING`) save BUL_DATA only (`TR_BUL_BOOKING.cs:3064-3140`); there is no
`Ac_Ledr` call in the form, although Delete removes AC_DATA rows of the voucher (`:3261`) — why is open. Bul Sales
(`TR_BUL_SALE`) delivers: it adds the delivered weight to the booking's `BUL_DATA.ADJ_WT` (`TR_BUL_SALE.cs:9061`),
then `Wh_Sales_Ledr` (68 legs from RATE_CUT_DATA, `Ac_Ledr.cs:613-779`), `Bul_Sales_GST`, `Wh_Sales_Rojmel`,
`Wh_Sale_Stk` (`TR_BUL_SALE.cs:9063-9074`). Rate Cut (`TR_WH_SALE`, book RATE CUT) uses the same family
(`Wh_Sales_Ledr`, `Wh_Sale_Stk`, `TR_WH_SALE.cs:13325-13334`); `Wh_Sale_Stk` handles WH SALES, RATE CUT, VP PARCEL,
BUL WH SALE and TOUR SALES (`Ac_Stock.cs:137-166`). Bul Report shows bookings and adjustments (`RP_ALL` PanelBul,
`RP_ALL.cs:6698-6703`; BulCustBooking, BulCustAdjust).

### 4.4 Angadia parcels (VP)

Vp Parcel (`TR_VP`) saves RATE_CUT_* rows with book VP PARCEL and posts `VP_Ledr` (24 legs from RATE_CUT_DATA,
`Ac_Ledr.cs:1723-1787`), `VP_Rojmel`, `Wh_Sale_Stk` and `Dm_Vp_Sale_Sale_Detl` (`TR_VP.cs:5815-5824`). Vp Adjust
(`TR_VP_ADJ`) saves VP_ADJ_DATA, adds the received amount + kasar to `RATE_CUT_DATA.VP_ADJ_AMT` (`TR_VP_ADJ.cs:2631`;
reversed on delete), posts `VpAdj_Ledr` (8 legs, `Ac_Ledr.cs:1808-1836`) and re-posts the parcel's `VP_Ledr`
(`TR_VP_ADJ.cs:2709-2772`). Vp Report (`RP_ALL` pnlVp) reads both.

### 4.5 Extra accounting vouchers

- Labour Work (`TR_SALE_LBR`): `Labour_Ledr` (49 legs from LBR_DATA, `Ac_Ledr.cs:1201-1320`), `Labour_Stk`
  (`Ac_Stock.cs:216-229`), `Dm_Sale_Lbr_Detl` (`TR_SALE_LBR.cs:9423-9435`).
- Old Item Sales (`TR_PURC`, OLD ITEM SALES): `OldSale_Ledr` (`Ac_Ledr.cs:1536-1599`), `OldSale_RojMel`, no GST
  call, `OldSale_Stock` (`TR_PURC.cs:13226-13269`).
- Bill Wise Rec (`TR_BILL_TO`): CASH_DATA + BILL_OS_DATA; `Bill_to_Bill_Ledr` (6 legs from CASH_DATA,
  `Ac_Ledr.cs:1638-1653`); old metal taken in goes to stock with `Bill_to_Bill_Stk` (`+`, BILL REC,
  `Ac_Stock.cs:555-564`) (`TR_BILL_TO.cs:4917-4923`).
- Other Expenses / Other Income (`TR_OTH_PURC`): PAY_DATA/PAY_DETL, `Oth_Purc_Ledr` (14 legs from PAY_DATA,
  `Ac_Ledr.cs:1600-1637`; `TR_OTH_PURC.cs:3817`).
- E Invoice (`TR_SL_EBILL`): `EInvoice_Ledr` (16 legs from SL_DATA, `Ac_Ledr.cs:1837-1872`), `EInvoice_Stk`,
  `Dm_Sale_eInv_Detl` (`TR_SL_EBILL.cs:7546-7558`).
- Sl Quotation (`TR_SALE`, SL QUOT): the Sales form with the quotation book; `Sales_Ledr` selects only
  `MAIN_BOOK IN ('SALES')` rows (e.g. `Ac_Ledr.cs:120-128`), so a quotation posts no ledger legs (every leg of
  `Sales_Ledr` not traced).
- Bank Reconcile (`UT_BANK`) only sets or clears `AC_DATA.CLR_DATE` (`UT_BANK.cs:1752-1759`). The `BANK_RECONCILE` table that the desktop's Data Refresh
  rebuilds from the ledger is read by no web screen; Data Refresh left the web (owner decision, 2 Jan 2027), so a Standard
  Bank Reconcile that needs it must write it itself (desktop-adaptations.md, "BANK_RECONCILE is not needed on the web").

### 4.6 Stock and tag tools

Physical Stock saves a count (BAR_CAN_DATA/DETL) and moves no stock. Counter Trfr (same form) rewrites
`BAR_DETL.TBL_CODE` and `APR_DETL.TBL_CODE` from the voucher (`TR_PHYSTK.cs:3644-3660`). Tag Transfer (`TR_TAG_CAN`,
TAG TRFR) stores the target item (`TRFR_IT_CODE`, `TR_TAG_CAN.cs:5146-5149`) and writes stock with `Tag_Can_Stk`,
which covers TAG CANCEL, STOCK ADJUST and TAG TRFR and uses TRFR_IT_CODE (`Ac_Stock.cs:48-59`;
`TR_TAG_CAN.cs:5271-5275`). Tag Wt Change (`TR_TAG_WT_DIFF`) posts `Tag_Wt_Diff_Ledr` (34 legs from LBR_DATA,
`Ac_Ledr.cs:940-1023`) and `Tag_Wt_Diff_Stk` (`-` old / `+` new, `Ac_Stock.cs:202-215`) (`TR_TAG_WT_DIFF.cs:8333-8342`).

### 4.7 Masters that feed other screens

- Labour and Item Touch (`MS_AUTO_ITEM`) fill TOUCH_MAST. Outside Lite, Purchase, Wholesale Sales, Rate Cut,
  Labour Work and Bul Sales read it to default a party's touch and wastage (section 5, rows 1-3).
- Trade Master (BAL_GR) feeds Final Reports and Stock With Fine (both read BAL_GR).
- Account Group feeds everything that groups accounts (Final Reports, Party Os).

### 4.8 Reports

Reports that read Standard vouchers: Kr Report, Reparing Rpt (4.1), Jadtar Ledr/Rpt (4.2), Bul Report (4.3), Vp
Report (4.4). Reports that read Lite data but are Standard-only: Party Os, Final Reports, Trading, Rojmel, Sale/Purc
Zoom, Old Stock, Stock With Fine, Item InOut, Tag Estimate, Tag Image, Address Print. Rojmel reads ROJ_MEL_DATA,
which every voucher already writes in Lite through `Ac_Rojmel.*`, so it needs no new posting.

---

## 5. Lite screens that behave differently in Standard

From every `MsSoftType` test outside `MDI_FORM.cs` where Lite and Standard get different answers (tests that only
name U/P/A/E give Lite and Standard the same answer and are left out).

| # | Screen (Lite menu) | File:line | Lite | Standard | Web now |
|---|---|---|---|---|---|
| 1 | Purchase (`TR_PURC`, when purchase-with-HM-tax is off; `MDI_FORM.cs:7772-7798`) | `TR_PURC.cs:6639-6672` | no lookup | on a new voucher, item + party found in TOUCH_MAST fills Touch (col 18) and Wastage (col 19) and recomputes fine (col 21) | not found in the web purchase module (no TOUCH_MAST read there) — gap |
| 2 | Wholesale Sales (`TR_WH_SALE`) | `TR_WH_SALE.cs:6534`, `:10736`, `:11116-11150` | no lookup | fills touch / wastage (cols 20, 21) from TOUCH_MAST on the issue grid and the received grid; `:10736` only when `MsSlRowChange = 'Y'` | web reads TOUCH_MAST rates for the tag pick (`wholesaleTagPick.ts`, `AcOthRate`), not the touch/wastage default — check |
| 3 | (Standard forms, same rule) | `TR_SALE_LBR.cs:7435`, `TR_BUL_SALE.cs:4595`, `:7531` | — | same TOUCH_MAST default | part of those forms' work |
| 4 | Sales posting (`Ac_Ledr.Sales_Ledr`) | `Ac_Ledr.cs:124-129` | posts legs 19/20: SCHM_AMT from the party to SCHM_AC | **not posted** | web posts the scheme leg whenever the account is set, with no edition test (`salePosting.ts:133`, `saleLedger.ts:146-149`) — gap if a Standard sale can carry SCHM_AMT (Scheme menus are Pro; not verified) |
| 5 | Sales party help (`TR_SALE`, when sales-with-HM-tax is off) | `TR_SALE.cs:17477-17485` | excludes accounts of group 15 (Loans and Advances) | includes them (the test is `MsSoftType == "S"` only, so Pro and above exclude again) | done: `web/apps/api/src/modules/masters/lookup.ts:213-249` |
| 6 | GST Report (`RP_GST`) | `RP_GST.cs:1649-1656`, `:2594-2598`, `:3114-3118`, `:3420-3424` | CSV, GSTR-1, Print, Save buttons and the voucher grid hidden; the three zoom buttons run GSTR-1 / Print / Save instead | the section-type zoom grids (`MSG_VCH`) and the four buttons work | web follows Lite (`useGstReport.ts:171`); the Standard zooms are partly there (`gstReportSections.ts` views) — check |
| 7 | Ledger Report (`RP_LEDR`) | `RP_LEDR.cs:4587-4590` | "Time Wise" hidden (also Basic) | shown | done: `editionGate.ts` `ledgerAgeingRefusal` |
| 8 | User Create (`MS_USER`) | `MS_USER.cs:1486-1492`, `:1570-1581`, `:1601-1612` | rights grid and User Rights button hidden | shown; rights listed for `SM_TYPE IN ('L','B','S')` | done: `aboveLiteRefusal` (`editionGate.ts:74-81`, used in `routes/userMaster.ts:137`); the Standard rights list needs the `S` forms |
| 9 | Company (`MS_COMPANY`) | `MS_COMPANY.cs:5911-5915` | only company code 01 | no limit | done: `COMPANY_LIMIT` (`packages/core/src/editions.ts`); Lite is unlimited on the web by owner decision |
| 10 | MDI shortcuts | `MDI_FORM.cs:11166-11172`, `:14052`, `:14162` | F10 Reminder, F11 Rojmel, Home hidden; F11 and Ctrl+F12 refuse | shown and open Rojmel / Tag Estimate / reminders | not checked |
| 11 | Report and Other ribbons | `MDI_FORM.cs:10763-10767`, `:10796-10800` | no "Extra" group | "Extra" header (empty unless `More` rows exist) | not needed |

Same answer for Lite and Standard (checked, no change): `TR_SALE.cs:18860`, `TR_SALE_HM.cs:13690`,
`TR_SALE_ORD.cs:11225` (test is L or S), `UT_SETTING_MAIN.cs:8664` (L, S or P). `TR_TOUR_SALE` and `TR_TOUR_ORD`
have L tests too, but their menus are Enterprise. `TR_LEDR_ADJ.cs:3624-3632` and `TR_PR_SL_UAE.cs:9056-9064` have
the group-15 rule but belong to an Advance menu and the UAE form.

---

## 6. Open questions — to check on the real desktop if the vendor agrees

1. Does the "Extra" group under Report / Other appear empty in Standard?
2. With a single location and no bullion switch, is E Invoice hidden on the lab desktop (slot 20 collision, section
   2)? On a vendor-current menu it should not be.
3. Does the Mfg ribbon appear at all on a plain Standard install (expected: no)? If a manufacturing type is set, do
   the Jadtar menus open (expected on the lab copy: no, `BTN_NAME` mismatch)?
4. Purchase and Wholesale Sales: with a TOUCH_MAST row for the party and item, do Touch / Wastage fill on a new line
   in Standard and stay blank in Lite? Does editing an old voucher leave them as saved?
5. A Standard sale with SCHM_AMT: is it possible at all (Scheme is Pro)? If yes, confirm no 19/20 legs.
6. GST Report in Standard: list the section types and what each zoom grid, CSV and GSTR-1 export produce.
7. Sale Booking / Purc Booking: does saving write any AC_DATA (the form deletes AC_DATA on delete but has no posting
   call)?
8. Bul Sales: how is a delivery allocated to several bookings (ADJ_WT), and what does Bul Report show as pending?
9. Vp Adjust: partial receipts, kasar and refunds; what Vp Report shows afterwards.
10. Repairs: do any of the four repair vouchers move stock (no `Ac_Stock` call found)?
11. Jadtar stages: confirm only FTNG/CHEDIYA/PARA move stock (`Ac_Stock.cs:384-393`).
12. Counter Trfr and Physical Stock: no stock rows in the normal branch — confirm on the stock report.
13. Tag Transfer: the stock effect per item (out of the old item, into TRFR_IT_CODE).
14. Whatsapp / Sms: what is shown without a WhatsApp registration; Whatsapp hidden?
15. Ctrl+O and Ctrl+B: which hidden menus appear in Standard.
16. User Create in Standard: which rights rows the grid lists (every L+S menu, separators?).
17. Setting / Setting Main in Standard: which panels and switches are visible compared with Lite.
18. Each print listed in section 3 (RPT names) — the layouts were not opened.

---

## 6a. Seen on the real desktop (2 Jan 2027, lab desktop run as Standard by the vendor's leave)

Looked at only, nothing saved; the lab books were restored afterwards and proven equal (every table, every program
file, the Lite menus and a known Lite report). Pictures stay on the laptop (lab books).

- **Menus on screen: 88**, the 48 of Lite plus 40. New tab **Karigar** (9: Kr Issue, Kr Received, Kr Design Isu, Cust
  Repar Rec, Kr Repar Isu, Kr Repar Rec, Cust Repar Isu, Kr Report, Reparing Rpt) and a **Home** tab. Added to the Lite
  tabs: Company +5 (Account Group, Trade Master, Setting, Setting Main, Year Select); Master +3 (Counter, Labour, Item
  Touch); Tran 1 +2 (Rate Cut, Sl Quotation); Tran 2 +7 (Labour Work, Old Item Sales, Bill Wise Rec, Other Expenses,
  Other Income, Vp Parcel, Vp Adjust); Other +9 (Reminder Entry, Physical Stock, Tag Transfer, Tag Wt Change, Whatsapp,
  Extra, Sms, Labour Update, Counter Trfr); Reports +5 (Party Os, Final Reports, Tag Estimate, Tag Image, Trading
  Report).
- **Against section 2's count (about 48 new):** 40 seen. Not on screen, as section 2 expects: the Mfg ribbon, Sale
  Booking, Purc Booking, Bul Sales, E Invoice (the lab's slot collision), Vch ReNumber, Data Export, Estimate Reset.
  Also not on screen: Bul Report, Vp Report, Bank Reconcile and the other reports of section 3a that have no side-list
  item here — to be named one by one in a later pass (question 15 covers the key combinations).
- **36 of the 40 opened** and were pictured; Year Select, Whatsapp, Extra and Sms were left shut.
- **Counter Trfr opened nothing** from the side list (no form, no message).
- **Other Income, Purchase and Sales first ask which book** (a book help window) — Lite's Purchase and Sales open
  straight away on this company.
- **The company screen asks for a location** after the company code (Lite asks only the company).
- No message about demo, licence or registration appeared.
- Answers to section 6: question 17 (Setting / Setting Main) — Setting Main shows the three panels Setting1,
  Advance Control and Setting3; question 1 — Other shows an "Extra" item (not opened).

## 7. Suggested build order for the web

The web already has a page for almost every Standard menu (PARTIAL or REPORT in `menu-catalog.jsonl`), so the work is
mostly finishing, not starting. Suggested order, highest value and lowest risk first:

1. **Lite-screen changes (section 5 rows 1, 2, 4, 6)** — they touch screens shops already use: the TOUCH_MAST default
   in Purchase and Wholesale Sales, the scheme-leg edition test, the Standard GST report buttons. Small, but they
   change money and stock, so each needs a desktop comparison.
2. **Masters that feed vouchers**: Labour and Item Touch (TOUCH_MAST matrix), Counter, Account Group, Trade Master,
   Labour Update. S–M each; needed by step 1 and by Final Reports.
3. **Reports on Lite data**: Party Os modes, Final Reports, Trading, Rojmel modes, Sale/Purc Zoom drill-down, Stock
   With Fine, Item InOut modes, Old Stock, Tag Estimate (add to navigation), Address Print. No new posting; mostly
   queries and layouts. M overall.
4. **Extra vouchers**: Bill Wise Rec, Other Expenses / Income, Old Item Sales, Labour Work, Bank Reconcile, E Invoice
   (and E CrntNote). Each posts AC_DATA; finish reopen/edit/print and compare the write set.
5. **Karigar**: Kr Issue, Kr Received (tags, lots, GST), Kr Design Isu (switch the web to the APR write set), the
   four repair vouchers and the two reports. L overall; one family.
6. **Stock and tag tools**: Tag Transfer, Counter Trfr, Physical Stock, then Tag Wt Change (lift its containment
   last; it posts 34 legs).
7. **VP parcels** (Vp Parcel, Vp Adjust, Vp Report) and **bullion** (Rate Cut, bookings, Bul Sales, Bul Report):
   shared RATE_CUT family with Wholesale; do them together after Wholesale is certified. Gate bookings / Bul Sales
   behind a per-company bullion switch, as the desktop does.
8. **Communication and utilities**: Reminder Entry, Whatsapp, Sms, then the hidden ones (Vch ReNumber, Data Export,
   Estimate Reset) behind the same key combinations or an admin-only menu.
   **Estimate Reset first needs its own clean-up (recorded 2 Jan 2027).** The desktop ends with "Please Data Refresh
   After This Porcess" (`UT_IMPORT.cs:6431`), and Data Refresh has left the web (owner decision, 2 Jan 2027). The web's
   reset inserts the stock-adjust rows (`BAR_CAN_DATA`, `BAR_CAN_DETL`, book 163) without their `MAIN_STOCK` rows and
   leaves the `DM_DATA`, `LOT_DETL` and `REMARK_DATA` rows of the vouchers it deletes
   (`web/apps/api/src/modules/utilities/estimateReset.ts`); before the screen reaches a shop, the reset must write and
   delete those itself, with a test that the server command's checks then find nothing (desktop-adaptations.md,
   "Estimate Reset without Data Refresh").
9. **Jadtar / manufacturing (type `J`)**: nothing exists on the web; only for shops that use it. Build as one
   stage-voucher form (`TR_JDT_REC` pattern) + tag entry + two reports, behind a manufacturing-type switch; decide
   with the owner whether the web needs both the `J` and the `M` families.

Not verified in this phase: anything on screen, the `CO_SET` keys each form reads, the contents of the RPT files,
and the web pages' behaviour beyond their catalogue status and the code lines cited.
