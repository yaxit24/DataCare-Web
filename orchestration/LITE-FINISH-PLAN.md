# Lite finish plan: from today to a complete web Lite edition (30 November 2026)

This is the working plan for finishing the web version of the DataCareNext **Lite** desktop edition. It is written
for the **Claude main agent** that orchestrates the remaining work, for the **Kiro sessions** that implement it, and
for **OpenCode** workers that take bulk tasks. It replaces nothing in `AGENTS.md` (hard rules) and builds on
`orchestration/PLAN.md` (pipeline, quality ladder, merge queue). Where the two disagree on scope or order, this file
wins until it is closed.

Budget for the whole plan: about **20,000–25,000 Kiro credits**, plus the Claude main agent (planning, dispatch,
review, verification, merging) and some OpenCode capacity. Target: implementation complete in **1–2 days** of many
parallel Kiro sessions on the new Windows machine, followed by the verification wave.

---

## 0. How to use this file

- Companion files in [`lite-finish/`](lite-finish/README.md): one ready brief per work package, port slots
  ([`PORTS.md`](lite-finish/PORTS.md)), dependencies and merge order ([`ORDER.md`](lite-finish/ORDER.md)) and the
  Data Refresh recipe per voucher family ([`DATA-REFRESH-RECIPES.md`](lite-finish/DATA-REFRESH-RECIPES.md)). Setup:
  [`SETUP-WINDOWS.md`](SETUP-WINDOWS.md). New sessions start at [`START-HERE.md`](../START-HERE.md).

- The Claude main agent reads §1–§4 once, then runs the waves in §9 in order. Each work package (WP) in §9 is one
  Kiro session: one branch, one worktree, one pull request.
- A Kiro session gets the **session brief** in §10.2 filled in with its WP's rows from §5–§8. It must not pick up
  other work.
- Every item in this plan has an ID: `B` bug, `U` UI/UX inconsistency, `G` functional gap, `Q` owner question,
  `K` blocker, `D` decision already made. Pull requests name the IDs they close (`Closes: B03, G41`).
- When an item is closed, tick it here in the same PR (`[x]`). When something new is found, add it with the next free
  ID. Keep this file true.
- Sizes: **S** under half a day of human work, **M** 1–2 days, **L** 3+ days. Credit estimates in §11.

---

## 1. Goal and the adaptation rule

**Goal.** A web application that a real jewellery business can use instead of the Lite desktop: every Lite menu
does what the desktop does, end to end, with the same business results. SaaS administration (plans, pricing,
licensing, tenant admin, monitoring) comes **later** and is out of scope here.

**What must be identical to the desktop** (the core; never "adapt" these):

- Calculations: fine, touch, wastage, labour, rate, amounts, discounts, tax (CGST/SGST/IGST, TCS, TDS, hallmark
  tax), round-off, kasar, totals.
- Postings: ledger (AC_DATA), day book (ROJ_MEL_DATA), GST register (TAX_DATA), stock (MAIN_STOCK, tags), the
  outstanding register, order/approval adjustments.
- Workflow rules: modes, create / reopen / edit / delete, what is allowed when, the validations and the desktop's
  message texts.
- Report figures: the same rows, totals, balances and grouping as the desktop query.

**What may be adapted for the web** (keep the function, change the mechanics or the look):

- Screen layout and styling, as long as the fields, their order, the keyboard flow and the information shown stay
  equivalent and the screen works at **1366×768**.
- Offline/single-PC mechanics: backup (the server backs up continuously), Data Refresh (becomes check-and-repair),
  licence/registration checks (later, with SaaS plans), registry/INI settings, local printer setup, image folders.
- Crystal Reports prints become web prints with the **same content** (fields, totals, order), not pixel copies (D8).
- Every adaptation is recorded in `docs/handbook/web/desktop-adaptations.md` with the desktop reference. An
  unrecorded difference is a gap, not an adaptation.

The desktop source under `unified/src/csharp/DataCareNext/` is the authority. When in doubt: read the desktop code,
copy its behaviour, and record any deliberate difference (`datacare-desktop-parity-rule`).

---

## 2. Where we stand (measured 30 November 2026, `origin/main` 6d86c6aa)

| Measure                                                            | Result                                                                                                                                                                  |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API tests, all, with database                                      | **5,629 / 5,629 pass** (483 files, 11 min)                                                                                                                              |
| Browser feature suite (CI, Linux)                                  | **1,324 / 1,351 pass, 27 blocked, 0 failing** across 46 modules                                                                                                         |
| Browser suite, local macOS full run                                | 1,323 pass, 26 blocked, 3 failed; on rerun 2 were load-timing flakes and 1 is a macOS-only keyboard difference (U23)                                                    |
| Visual probe, 49 Lite screens at 1366×768 (`run-visual-probe.mjs`) | all load in 0.6–1.0 s; 2 screens hit a missing API (B01); 11 screens have controls past the right edge (U02); most transaction screens open with no field focused (U03) |
| Real desktop year replay (owner-approved, local, aggregate only)   | Cash/Bank 289 / 289 match; Purchase 45 / 51 match, 6 unverified by design, 0 differ; Sales 189 / 189 post the same money (only the older build's leg numbering differs) |
| **Full replay of the real desktop year through the web API** (`replay-desktop.mjs`, 30 Nov, aggregate only) | 635 of 685 vouchers replayed, 206,015 fields compared, 2,617 differences. Fine JV 14/14 identical; Contra 36/37; Cash/Bank 289/289 post identically (only a renamed book's display name differs); Purchase 32/51 identical, 23 refused (B23); Sales 187 replayed — money postings identical apart from the older build's leg numbering (D10), column findings B25–B27, U25; Sales Order 7/42 and Wholesale 3/15 identical (B28, B29, U25); Rate Cut 25 not replayable yet (no builder, G59) |
| **Business-flow test as an operator** (1 Dec, `main` 912a0161, Lite sidebar, empty demo company, desktop source as reference) | Party, Item, Daily Rate, Tag Opening, Sales (tag scan, cash), Cash Received, Purchase, Sales Return, Sales Order, Tag Stock, Stock Report, Ledger. Postings, stock movement and reports were right; 19 new findings: B31–B41, U26–U31, G60, X06 (high: B35 tag priced at 0, B37/B40/B41 dates shifted by the UTC/local mix, B32/B39 blank Enter picks a row) |
| **Mac QA round 2** (1 Dec, `main` 6ac432dd; Claude + 3 Kiro testers driving the real screens with Playwright at 1366×768, every finding checked against the desktop source) | Remaining 30+ Lite screens: Wh Sales, Purchase Rtn, Cash/Bank (single and multi-line), Contra, Fine Jv, Party Opening, Tag Cancel, Stock Adjust, Tag Print, Only Tag Entry, Item Opening, Approval Rtn, Order Cancel, the masters, company utilities, and the Sales/Purchase/GST/Ledger/Cash Bank/Approval/Order/HuId reports. Verified: WP-X1 date guard (desktop text), WP-A2 shell on Sales, Wh Sales postings, GST report figures. 31 new findings B100–B112, U100–U111, G100–G103 (high: B100 tax by rate, B101, B104, B106, B108, B110, B112). Year Create / Balance TrFr / Lock Date wait for WP-C1. |
| **Mac QA scenarios** (1 Dec, Claude tester, Playwright at 1366×768) | Order advance → sale, approval → sale + return, part cash/part card with discount and kasar → receipt: postings, stock, ledgers and reports close correctly. Old-gold exchange blocked (G104); purchase/return only on non-tax books (G104). New: B114–B116, U114, G104–G106. |
| **Mac verification + counter day** (1 Dec, `main` e8bb8476) | **WP-V1 verified as an operator**: B104, B105, B106, B107, G101, B38, G60, B08, B09 pass; G102 'N' path only. Counter day (keyboard only, 6 sales incl. edit/delete/reprint, 2 purchases, 8 tags, end-of-day reports): reports agree with entries; fine, labour %, discount, kasar, card/cheque/UPI, IGST and reversals right. New: B117-B124, U115-U121, G107-G108 (high: B119, B120, B121, B122). |
| **WP-C1 verified as an operator** (1 Dec, `main` 09f75cbf) | Lock Date (texts, voucher refusal on/before the date, edit/delete refused), CUR_USE = 'Y', Year Create + switch, Balance TrFr parties and item pcs/weights (run twice = same rows), Company edit — pass. New: B125 (new-year Stock Report empty), B126, U122-U124; G42 still open. WP-X2 merged with B32/X06/U27 partly done → B127, U125 (WP-X2F). |
| **Mac report cross-check** (1 Dec, Kiro K4) | Ledger (Summary/Detail/Voucher Summary), Stock, Tag Stock, Sales, Purchase, Gst, Cash Bank, Approval, Order and HuId reports reconciled to the voucher rows and to each other: all agree, except GST B2CS/HSN with bill discounts (B128, high). UI: U126-U129. Mac reviews posted on Windows PRs #355, #359, #360, #362; #360 merged with its review open (B129). |
| Static desktop-vs-web audit of all 49 menus (5 audits, 28 Nov)     | 5 complete, 34 minor gaps, 10 major gaps (table below)                                                                                                                  |

| Menu group                             | Complete                              | Minor gaps                                                                                      | Major gaps                                              |
| -------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Masters and openings (13)              | Product, Item, AutoItem, Item Opening | Party, Address, Employee, Tax, Group, Party Opening, Daily Rate, Tag Opening, Only Tag Entry    | —                                                       |
| Company utilities (8)                  | —                                     | Company, Year Create, Balance TrFr, Books, User Create, Data Backup, Data Import                | Data Refresh                                            |
| Vouchers, stock, approval (12)         | —                                     | Cash Received, Cash Payment, Contra, Fine Jv, Tag Cancel, Stock Adjust, Tag Print, Order Cancel | Bank Received, Bank Payment, Approval Isu, Approval Rtn |
| Sales and purchase (6 + Hallmark Sale) | —                                     | Purchase, Purchase Rtn, Sales Order, Sales, Wh Sales                                            | Sales Return, Hallmark Sale (D14)                       |
| Reports (10)                           | HuId Report                           | Stock Report, Tag Stock, Purchase Rpt, Approval Rpt, Order Report, Gst Report                   | Ledger Report, Sales Report, Cash Bank                  |

**Important caveat on the browser numbers.** The suite runs as a tenant with edition **All** at **1600×1000**. The
Lite sidebar (`lib/liteMenus.ts`) and the 1366×768 layout were not exercised by it (U01, U02). Green cases prove
behaviour, not that the screen is right for an operator.

---

## 3. Decisions already made (do not re-ask)

| ID  | Decision                                                                                                                             | Date      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| D1  | Sales round-off copies the desktop: typed only, no automatic '99' leg                                                                | 27 Nov    |
| D2  | Old gold on a sale: the linked URD purchase flow (desktop books 043/044; company may use another URD book)                           | 27 Nov    |
| D3  | Order advance from another customer's order / above the open amount: allowed, with an explicit confirmation                          | 27 Nov    |
| D4  | Company reset: clears data, keeps the company; second confirmation; server archives deleted rows                                     | 27–28 Nov |
| D5  | Licence-expiry save refusals: **not ported now**; plans/licensing come with the SaaS admin later                                     | 30 Nov    |
| D6  | WhatsApp: a simple **share button** (wa.me / WhatsApp Web), **last priority**; server-side WhatsApp only shown as "beta" in the UI   | 30 Nov    |
| D7  | Data Import: **Lite Soft** importer only                                                                                             | 30 Nov    |
| D8  | Prints: same content as the desktop report (fields, totals, order) in a clean web layout                                             | 30 Nov    |
| D9  | Wholesale interest/silver cut stays dormant (desktop-adaptations.md)                                                                 | earlier   |
| D10 | 2024-25 desktop data was written by an older build; Data Refresh writes the **current** source's ledger keys                         | earlier   |
| D11 | Data Refresh Apply per family only after fixtures check clean **and** a real-year replay shows no `differs`                          | 28 Nov    |
| D12 | Merging: the Claude main agent merges its own in-scope PRs once all required CI checks are green and local DB/browser tests were run | 28 Nov    |
| D13 | Progress is judged against the desktop source, not only by green tests                                                               | 28 Nov    |
| D14 | Hallmark Sale (TR_SALE_HM) is in scope with **high priority** (wave 1, WP-T5)                                                        | 30 Nov    |
| D15 | Some Lite shops run several locations: build Party Opening's location-wise contra opening (G39)                                      | 30 Nov    |
| D16 | Rate-cut order postings copy the desktop exactly (one-sided day-book 07 / ledger key 11 against 00008) (G18)                         | 30 Nov    |
| D17 | Card/UPI modes on Cash/Bank vouchers stay, recorded as a web addition                                                                | 30 Nov    |

---

## 4. Questions for the owner

Each has a default the work follows until answered, so nothing blocks on them.

| ID  | Question                                                                                                                                                         | Default until answered                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Q01 | Is **Hallmark Sale** (TR_SALE_HM) part of Lite? It is not one of the 49 menus; the desktop may open it instead of TR_SALE for some registrations.                | **Answered: D14**                                      |
| Q02 | User Create **"Menu Update"** button (rebuilds MENU_DATA and rights): port, or record as a web adaptation?                                                       | Record as adaptation (the web derives menus from code) |
| Q03 | Company **Url Set** (BtnUrlSet / tHttpPath): needed?                                                                                                             | Not ported; recorded as adaptation                     |
| Q04 | Party Opening **location-wise contra opening** (OpStk_Val): do Lite customers run more than one location?                                                        | **Answered: D15**                                      |
| Q05 | Party Opening hidden **A/B merge**: port or record?                                                                                                              | Record as adaptation                                   |
| Q06 | Rate-cut order postings (#269): desktop posts one-sided day-book 07 / ledger key 11 against 00008. Exact, balanced equivalent, or keep today's balanced entries? | **Answered: D16**                                      |
| Q07 | Order Report "Making Panding/Summ": desktop hides fully adjusted orders only for registration HM310NEPK. Keep the general behaviour?                             | General behaviour                                      |
| Q08 | Approval Report: which setting supplies the A/B data type (MsDataType, D3)? Where does MsAllBranchAcShow live?                                                   | Session data type; all branches shown                  |
| Q09 | Tag Print item-detail amount: "1,235" or "1235"? Daily Rate: clear the screen after save like the desktop?                                                       | Desktop behaviour where the source is clear            |
| Q10 | Card/UPI on Cash/Bank vouchers (TR_CASH has no such mode): keep the web's extra modes?                                                                           | **Answered: D17**                                      |
| Q11 | Year Create: should the web switch the session into the new year automatically (desktop says "Now ReOpen Software")?                                             | Show message and offer a switch button                 |
| Q12 | Desktop "Company Type B" save refusals: is a Lite company ever type B?                                                                                           | Port the refusal (cheap, matches desktop)              |
| Q13 | Employee F1 "create account" from help: modal or open Party page?                                                                                                | Modal                                                  |
| Q14 | Last-year Sales Order save: desktop asks to confirm, web refuses. Allow with confirmation?                                                                       | Allow with confirmation (desktop)                      |
| Q15 | Ledger Report opening silver: desktop reads CR_GL_FINE for silver (a desktop bug). Copy or correct?                                                              | Correct (use silver columns), record as deliberate     |

---

## 5. Bugs (wrong result, broken output, or a broken screen)

| ID      | Bug                                                                                                                                                                                                                                                               | Evidence                                                                 | Size | WP    |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---- | ----- |
| [x] B01 | Lite menu **Purchase Rpt** opens the generic report page `/reports/purchase-register`, which calls a non-existent `/api/reports/purchase-register/filters` (404). The finished RP_ALL screen is `/reports/purchase-report`.                                       | probe; `lib/liteMenus.ts`; `app/(app)/reports/[report]/page.tsx:234`     | S    | WP-A1 |
| [ ] B02 | **Cash Bank** report is a placeholder: generic page, `/filters` 404, no date range, account, opening row or running balance, no scheme mode, no prints.                                                                                                           | probe; `reports2.ts:25-58`; desktop RP_CASH_BANK.cs:1648-4310            | L    | WP-R3 |
| [ ] B03 | **Sales Return credit-note print has no lines**: page calls `/api/sales/credit-note` which reads SL_DETL; returns live in SL_DETL_RTN. `/sales-returns/:vchNo/print` is never called.                                                                             | sale-return/page.tsx:767,:781; invoice.ts:38                             | S–M  | WP-T2 |
| [ ] B04 | **Sales Return `RTN_*` header columns not written** (G246): RTN_NET_AMT, RTN_TOT_AMT, RTN_CASH_AMT, RTN_CHQ_AMT, RTN_CARD_AMT, RTN_KASAR_AMT, RTN_BILL_OS. Sales Report's return variant misses web returns; the edit log reads 0. 3 browser cases blocked on it. | TR_SALE_RTN.cs:12707-12809; salesReturn.ts:443/508; salesQuery.ts:59/171 | M    | WP-T2 |
| [x] B05 | **Wh Sales never sets SL_ORD_DETL.TAG_SALE**: an order filled through Wh Sales never shows delivered.                                                                                                                                                             | TR_WH_SALE.cs:13341,:13571                                               | M    | WP-T4 |
| [ ] B06 | **TAG PURCHASE never writes BAR_DATA** (desktop rewrites on save, deletes on voucher delete).                                                                                                                                                                     | TR_PURC.cs:13297-13310, :13893                                           | M    | WP-T1 |
| [ ] B07 | Purchase **WITH_STOCK** written null; desktop defaults blank to 'Y' (or 'N' when MSG[1,3] set).                                                                                                                                                                   | TR_PURC.cs:13149-13168; purchase.ts:864                                  | S    | WP-T1 |
| [x] B08 | Payment screen banner says "Payment edit is not available — delete and re-enter" while it does send `PUT /payments/:vchNo`.                                                                                                                                       | PaymentForm.tsx:~507                                                     | S    | WP-V1 |
| [x] B09 | Multi-line Cash/Bank vouchers cannot be edited (save disabled, no `PUT …/multi`).                                                                                                                                                                                 | PaymentForm.tsx:~540                                                     | M    | WP-V1 |
| [ ] B10 | Sales Report session data type A/B not applied (also Purchase and Order reports).                                                                                                                                                                                 | RP_ALL.cs:7572-7945; salesQuery/purchaseQuery/orderQuery                 | S    | WP-R2 |
| [x] B11 | Lock Date cannot be set anywhere on the web (desktop: Company form double-click → CO_SET.LOCK_DATE). Period locking therefore cannot be used.                                                                                                                     | MS_COMPANY.cs:7253-7277; settingsCatalog.ts:655                          | S    | WP-C1 |
| [ ] B12 | No usable Data Backup **restore** (POST /backup/restore gated off; tenantConfig import not built). A backup can be taken but never brought back.                                                                                                                  | txn.ts:4576-4578                                                         | M–L  | WP-C3 |
| [ ] B13 | Sales: party outstanding limit (AC_MAST.AMT_LIMIT) not enforced.                                                                                                                                                                                                  | TR_SALE.cs:14930-14966                                                   | S    | WP-T3 |
| [ ] B14 | Sales: credit-note row can exceed the note's value; duplicate UPI ID across vouchers not refused; minimum labour % not enforced.                                                                                                                                  | TR_SALE.cs:6663, :7075, :13114                                           | S    | WP-T3 |
| [ ] B15 | Purchase Rtn: loose-item negative stock allowed when MsNegativeStkSale='N'.                                                                                                                                                                                       | TR_KR_ISU.cs:3917                                                        | S–M  | WP-T1 |
| [ ] B16 | Sales Return: counter code not mandatory on received tags when COUNTER_STK='Y'.                                                                                                                                                                                   | TR_SALE_RTN.cs:12321-12347                                               | S    | WP-T2 |
| [ ] B17 | Hallmark Sale: cheque/card have no bank/card account picker, so the API refuses those vouchers.                                                                                                                                                                   | sales.ts:1016                                                            | S    | WP-T5 |
| [ ] B18 | Tag Opening: web refuses any edit save when a tag is sold; desktop only guards row removal (with its two messages). Web row removal has neither the message nor the sold check.                                                                                   | TR_TAG_OPBL.cs:7675-7682, :10724-10870; stockVoucherLifecycle.ts:1275    | M    | WP-M2 |
| [x] B19 | Stale code comment in autoItem.ts says TAX_FREE_ITEM / EMP_COM_PRC are missing (they are written).                                                                                                                                                                | modules/masters/autoItem.ts                                              | S    | WP-M1 |
| [ ] B20 | **Tag Opening never sets SL_ORD_DETL.TAG_GEN**: desktop sets 'Y' on save through the BAR_DETL order link and resets 'N' on delete (TR_TAG_OPBL.cs:11303, :11312, :11404, :11413); nothing under `modules/stock` touches SL_ORD_DETL.                              | verified 30 Nov                                                          | S    | WP-M2 |
| [x] B21 | **Blank CUR_USE treated as active**: desktop books are in use only when `CUR_USE = 'Y'` (DC_Main.cs:1495-1503); web uses `coalesce(nullif(CUR_USE,''),'Y') <> 'N'` (`auth/businessScope.ts:279,297`, `sales.ts`). Affects imported/legacy books.                  | verified 30 Nov                                                          | S    | WP-C1 |
| [ ] B22 | **Sales Return does not write BILL_OS_DATA**: desktop writes one outstanding row when the party is not 00045 and the bill total ≠ 0 (TR_SALE_RTN.cs:13194-13270); web `createSaleReturn` writes none (`salesReturn.ts:683-687`).                                  | verified 30 Nov                                                          | S    | WP-T2 |
| [ ] B23 | **Old-gold (URD) purchases in desktop books 043/044 are refused**: the desktop recognises these books by number and leaves `MAIN_BOOK` blank; the web purchase writer requires a `PURCHASE`/`TAG PURCHASE` main book, so all 23 such vouchers of the real year cannot be opened, edited or re-posted ("book 043 is not a configured book family"). | replay 30 Nov; TR_SALE.cs:18766-18803 (books 043/044) | S–M | WP-T1 |
| [ ] B24 | **Purchases on non-tax-invoice books write GST-register rows**: books 035/036 are `BOOK_TYPE 'F'`; desktop Purc_GST writes TAX_DATA only for `BOOK_TYPE 'T'` (Ac_Tax.cs:111-132); the web wrote TAX_DATA for them (2 vouchers, 4 rows). | replay 30 Nov | S | WP-T1 |
| [ ] B25 | **Sale line `TOT_AMT` excludes GST**: on every compared line the desktop's `SL_DETL.TOT_AMT` is exactly 1.03 × the web's (line total including 3% GST, TR_SALE.cs:15436 from grid column 35); ledger postings agree, but reports and prints that read `SL_DETL.TOT_AMT` differ. | replay 30 Nov (36 lines) | S–M | WP-T3 |
| [ ] B26 | **Sale header `OLD_GL` / `OLD_GL_AMT` stay 0 when old gold is taken** (15 real sales); ledger rows and SL_PR_DETL agree. | replay 30 Nov | S | WP-T3 |
| [ ] B27 | **Sale stock rows**: `MAIN_STOCK.SR_NO` is 2 higher than the desktop's on 265 rows; `VCH_SRNO` (tag serial) is lost on 3 tagged lines; `KR_NET_WT`/`KR_NWT` differ on 9 lines (≤ 1 g on 5). Check against Sale_Stk (Ac_Stock.cs:98-132) before changing. | replay 30 Nov | M | WP-T3 |
| [x] B28 | *(WP-T4: both are desktop build differences recorded in the replay oracle, `integration/replay/lib.mjs` KNOWN_BUILD_DIFFERENCES: the data rounded loose-line fine to 2 decimals up to July 2024 while the source formats "0.000", TR_WH_SALE.cs:9373-9388; the loose-line counter is the line's own typed cell, TR_WH_SALE.cs:11258-11281, Ac_Stock.cs:153, which the data filled with '001'. The web follows the current source, D10.)* **Wholesale fine weight differs by ≤ 0.01 g** on 5 of 15 real vouchers (AC_DATA.FINE_WT, RATE_CUT_DATA.SL_FINE/TOT_FINE_DR, RATE_CUT_ISU.ITM_FINE, MAIN_STOCK.ITM_FINE, ROJ_MEL_DATA.ITM_FINE) — a rounding-step difference in fine; and `MAIN_STOCK.TBL_CODE` (counter) is empty on 12. | replay 30 Nov | S–M | WP-T4 |
| [ ] B29 | **Ledger/day-book row shape differs on a few vouchers**: Sales 3 vouchers (3 AC_DATA rows missing + 3 extra) and 10 extra ROJ_MEL_DATA rows; Wholesale 2 AC_DATA missing + 2 extra, 1 extra day-book row; Sales Order 4 extra day-book rows; Contra 1 voucher `CRDR_TYPE`. Compare each with its desktop builder. *(WP-V2: the Contra voucher could not be examined without the real year; hypothesis: a stored blank or odd CRDR_TYPE that the replay's side() normalises to DR. Still open for the Contra part. WP-T4: the wholesale part could not be examined either, without the real year on this machine; the builders follow Ac_Ledr.cs:613-687 and Ac_Rojmel.cs:221-286 condition by condition.)* | replay 30 Nov | M | WP-T3 / WP-T4 / WP-V2 |
| [ ] B30 | **Purchase stone/component rows (PR_IDTL) differ** on 13 vouchers (rows matched by key do not line up; `AC_CODE` differs on 7). | replay 30 Nov | M | WP-T1 |
| [ ] B31 | **Daily Rate: Enter on Gold Rate does not move to Silver Rate.** It formats the value and keeps focus, so the silver rate is typed into the gold box (typing `76500` Enter `92000` left Gold = 76500.01, Silver empty). Desktop sends TAB on Enter from the date, gold, purchase and oz rates (MS_RATE.cs:2298, :2303-2310, :2466-2504) and focuses the grid after the silver rate (:2366). | business test 1 Dec | S | WP-M1 |
| [x] B32 | **Shared LookupPicker: Enter on a blank code picks the first row of a list the operator never saw.** Item master Pr Code → DM DIAMOND; Purchase blank Tag cell → tag RNG000001 (see B39). Desktop opens the MS_HELP dialog when the typed code is not found, blank included, and fills only on a pick (e.g. MS_ITEM.cs:3081-3110). Blank Enter must move on (optional cells) or open the help (mandatory cells), never pick. | business test 1 Dec | M | WP-X2 |
| [ ] B33 | **Tag Opening grid does no cell arithmetic.** Net stays blank after Gross 5.250 / Ls Wt 0.250; desktop sets NetWt = GrWt − LsWt and KrNwt = GrWt − KrOthWt on leaving the cells (TR_TAG_OPBL.cs:4939-4952, :6520-6546). Blank Touch shows Fine = Net (treated as 100). The item's labour rate (ITEM_MAST 450) is not proposed; BAR_DETL.LBR_AMT saved 0. | business test 1 Dec | M | WP-M2 |
| [ ] B34 | **Tag Opening: generated tag numbers are not shown after save.** The grid keeps showing `auto` although RNG000001/RNG000002 were written, so the operator cannot mark the pieces. Desktop shows the number in the grid after save (and prints the label). | business test 1 Dec | S | WP-M2 |
| [ ] B35 | **Sales: a scanned tag is priced at Rate 0 although the day's rate is saved.** When the tag has no MRP the desktop reads RATE_MAST.GR_RATE for the item's group on the voucher date (fallback: the loaded rate view) and sets Rate = GR_RATE/10 for gram-wise (RateType G), ×10 for K, as-is for 1 (TR_SALE.cs:12545-12575; item path :12854-12870). Web `applySaleTagPick` (lib/lineRecalc.ts:388-407) copies only BAR_DETL.ITM_RATE. A cashier who misses it bills only the making charge. **High.** | business test 1 Dec | S | WP-T3 |
| [ ] B36 | **Sales: the tag's labour is not carried into the line on scan** (BAR_DETL.LBR_RATE 450 → Making/g blank; also check LBR_PRC, less weight, other amount, MRP against the desktop's tag-scan block around TR_SALE.cs:12500-12545). | business test 1 Dec | S | WP-T3 |
| [x] B37 | **Dates and times mix UTC and local time** (see also B40, B41). Sale saved 00:53 IST on 1 Dec: SL_DETL.VCH_TIME and AC_DATA.ENTRY_TIME = 2026-11-30 19:23 (UTC). `voucherTimestamp` (api modules/vouchers/lifecycle.ts:69-88) takes the day from `toISOString()` (UTC) and rebuilds it as local time, which is written shifted again — a return with no date was stored as 29 Nov (B40). Desktop stores local wall-clock time (Now). Production servers run in UTC, so use the company's business time zone (Asia/Kolkata) for every "now", voucher time and entry time. **High.** | business test 1 Dec | M | WP-X3 |
| [ ] B38 | **Voucher No shows a fixed placeholder, not the next number.** Cash/Bank (`PaymentForm.tsx:281` `placeholder="00001"`) still shows 00001 after receipt 00001 is saved and after reload; Sales shows `auto` and `00001` in two boxes. Desktop shows the book's next number on load and after each save. Check every voucher form. | business test 1 Dec | S | WP-V1 (Cash/Bank done), WP-T3 (Sales) |
| [ ] B39 | **Purchase tag lookup offers tags already sold and of other items**, and a pick overwrites the line's item, Net and Touch (999 → RNG, Net 5, Touch 92 from sold tag RNG000001). Restrict the purchase tag help to what the desktop's TR_PURC tag help lists. | business test 1 Dec | S | WP-T1 |
| [ ] B40 | **Sales Return opens with a blank date and saves anyway**, with a wrong date: at 00:55 IST on 1 Dec the return of bill 00001 (1 Dec) was stored as 29 Nov, before its own bill (B37). Desktop defaults the voucher date to today. The save message appears far below the fold. | business test 1 Dec | S | WP-T2 |
| [x] B41 | **A typed voucher date is saved one day early when the API runs east of UTC.** Sales Order dated 01/12/2026 was stored as VCH_DATE 2026-11-30 (header and AC_DATA). `orderDate('2026-12-01')` is local midnight; `voucherTimestamp` (lifecycle.ts:70) takes the day from `toISOString()` = 30 Nov 18:30 UTC. Every writer that passes a local-midnight Date through `voucherTimestamp` is affected; the new Windows machine runs in IST, so local runs and tests there will see it. Same root cause as B37. **High.** | business test 1 Dec | S | WP-X3 |
| [x] B100 | **A second tax master at the same rate stops all billing.** *(WP-X1F: the Sales page sends the code: its Tax list offers the TAX_MAST header rows and a new bill opens with the default from `GET /sales/taxes`. Sale Return, Hallmark Sale and Purchase / Purchase Rtn with a blank Tax Code box still resolve by rate: B113.)* Creating any tax at 3% (Tax master, an ordinary operator action) makes every 3% sale refuse with "tax rate maps to multiple configurations: 3": the Sales page sends only the percentage and `taxPolicy.ts:136-145` resolves TAX_MAST by rate. Desktop takes the tax by code — the company/book tax code `MsTaxCode` (TR_SALE.cs:14170), item/party tax by TAX_NAME (:18664-18732). Send and resolve the tax **code**. **High.** | Mac QA 1 Dec | S | WP-X1 (follow-up) |
| [ ] B101 | **Purchase Return on a non-tax book charges GST and writes GST-register rows** (PRT, BOOK_TYPE blank): 3% defaulted, supplier debited ₹6,065 instead of ₹5,888, GSTINPUT credited, CGST/SGST TAX_DATA rows, the note shows in GSTR-2 CDNR. Desktop loads tax only when the book type is 'T' (TR_KR_ISU.cs:4563-4577), stores TAX_PRC 0 on the return detail (:5204-5207), and every `Purc_Rtn_GST` insert is guarded by BOOK_TYPE = 'T' (Ac_Tax.cs:229-246). Return-side twin of B24. **High.** | Mac QA 1 Dec | S | WP-T1 |
| [ ] B102 | Sales Report **Item Wise** and **Group Sales** refuse valid City and Area filters (desktop applies them, RP_ALL). | Mac QA 1 Dec | S | WP-R2 |
| [ ] B103 | Purchase Rpt **Group Purc** refuses valid City and Area filters. | Mac QA 1 Dec | S | WP-R2 |
| [x] B104 | **Cash Received multi-line: New keeps the loaded rows** (parties, amounts, kasar, remarks) and leaves Save enabled, so one click posts the old voucher again under a new number (`PaymentForm.tsx:90-132,519-540`). Desktop `CLEAR_DATA` clears every control and recreates a blank grid (TR_CASH.cs:2605-2673). **High.** | Mac QA 1 Dec | S | WP-V1 |
| [x] B105 | Cash/Bank: line remarks are saved in CASH_DATA.IT_DESC but **no REMARK_DATA row** is written, so Ledger Detail shows a blank remark. Desktop calls `Ac_Tax.Vch_Remark(...,3)` after every Cash/Bank save (TR_CASH.cs:3071-3091; Ac_Tax.cs:686-694). | Mac QA 1 Dec | S | WP-V1 |
| [x] B106 | **Bank Received / Bank Payment post to whatever bank the operator picks**, not the book's settlement account: the menus keep the generic RCT/PAY books (slot 1 = CASH) and the picked bank (100205) goes into CASH_DATA.REC_AC_CODE and every settlement leg (`cashBank.ts:394-398,460-488`). Desktop opens a configured BANK REC / BANK PAY book (MDI_FORM.cs:8052-8099) and Bank_Ledr always takes the settlement account from BOOK_DETL slot 1 (Ac_Ledr.cs:585-610); TR_CASH never writes REC_AC_CODE (TR_CASH.cs:3016-3062). **High.** | Mac QA 1 Dec | M | WP-V1 |
| [x] B107 | Cash Received F1 collapses a multi-line voucher to one row with an understated total (₹1,000 for ₹1,500), and F1 is unavailable after a voucher is loaded in multi-line mode (`PaymentForm.tsx:573-584`). Desktop help lists every CASH_DATA line with party, address, description, user, amount, kasar (TR_CASH.cs:3406-3434). | Mac QA 1 Dec | S | WP-V1 |
| [ ] B108 | **Contra writes AC_DATA legs on an inward Contra book.** CON is MAIN_BOOK CONTRA, BOOK_INOUT 'I'; the web always writes two ledger legs (`contra.ts:307-342,433-442`). Desktop `Contra_Ledr` inserts money legs only for MAIN_BOOK 'CONTRA' **and BOOK_INOUT 'O'** (Ac_Ledr.cs:842-845). **High.** | Mac QA 1 Dec | S | WP-V2 (follow-up) |
| [ ] B109 | Fine Jv F1 list shows **Total 0** for a 5.125 g voucher: the generic list sums CONTRA_DATA.DR_AMT (`vouchers/list.ts:100-109`), Fine Jv stores money as 0. Desktop help shows summed CrFine and DrFine per account (TR_CONTRA.cs:3135-3156). | Mac QA 1 Dec | S | WP-V2 (follow-up) |
| [x] B110 | **Party Opening can copy one party's opening into another.** After an opening loads, Party Code stays editable; typing another code and saving creates an identical OP_DATA/OP_DETL/AC_DATA opening for that party, and the page keeps the saved opening loaded (`ac-opbl/page.tsx:300-335,395-405`). Desktop makes Party Code read-only once loaded (TR_AC_OPBL.cs:2622) and clears after "Data Are Saved." (:2830-2831). **High.** Done (WP-M1F): the code is a read-only box while an opening is loaded, and Save, Delete and Cancel clear the screen; see desktop-adaptations.md. | Mac QA 1 Dec | S | WP-M1 (follow-up) |
| [ ] B111 | Ledger Report Detail and Voucher Summary omit the **opening balance row** and leave the opening out of the Dr/Cr footer totals (footer Cr ₹1,965.50 instead of ₹3,199.50; gold 0 instead of 8.370), although Closing includes it (`accountLedgerQueries.ts:374-420`). Desktop inserts an `Op Balance` row and adds the opening to the running Dr/Cr totals (RP_LEDR.cs:7023-7083, :7197-7231; Voucher Summary :7841-7900, :7994-8040). | Mac QA 1 Dec | S | WP-R1 |
| [ ] B112 | **Tag Opening / Only Tag Entry write a fake component row for every tag**: one BAR_IDTL row copying the tag's own item, pieces and gross weight (`stockVoucherLifecycle.ts:636`), which then flows into BAR_CAN_IDTL, APR_IDTL and the Tag Cancel / Stock Adjust / Approval prints as an extra line. Desktop writes BAR_IDTL only from the operator's component grid rows with non-zero Pcs/Weight/KrWt/NetAmt (TR_TAG_OPBL.cs:11188-11287); a blank grid writes none. **High.** | Mac QA 1 Dec | S | WP-M2 |
| [ ] B113 | **Other screens still resolve tax by rate** (spec review of #347): Sale Return (`sale-return/page.tsx:240,:392` → `salesReturn.ts:308-312`), Hallmark Sale (`hallmark-sale/page.tsx:71,:153` → `/sales`), Purchase and Purchase Return (`purchase.ts:570`, `purchaseReturn.ts:306` when the Tax Code box is blank). With two tax masters at one rate they are still refused (B100). Send the tax code like Sales does after WP-X1F (shared `SaleTaxField`). | Mac QA 1 Dec | S | WP-T2, WP-T5, WP-T1 |
| [ ] B114 | Sales approval import (Apr No) drops the labour: the API returns labourRate 500 but no labour type, so Making/g arrives blank (`lib/saleResidual.ts:179`) and the bill loses ₹500/g unless retyped. Desktop copies LBR_PRC, LBR_TYPE, LBR_RATE, LBR_AMT from the approval (TR_SALE.cs:20245-20257). (Tag-scan path is B36.) | Mac QA scenarios 1 Dec | S | WP-T3 |
| [ ] B115 | Approval Rtn: "Load lines" does not take the party from the issue; Save is refused "Please Insert Party and try" until it is typed (`ApprovalVoucherForm.tsx:158-184`). Desktop sets the party from APR_DETL.AC_CODE (TR_APR_ISU.cs:7622-7628). | Mac QA scenarios 1 Dec | S | WP-V3 |
| [ ] B116 | Sales invoice PDF: the HSN tax summary prints the taxable value **before** the bill discount (90,000) while tax and TAX_DATA use 89,000. Desktop taxes net minus discount (TR_SALE.cs:19202). | Mac QA scenarios 1 Dec | S | WP-P1 |
| [ ] B117 | Bank Received with Charges is refused "bank-charges account is not configured: book BKR slot 3 is missing": the BKR/BKP books WP-V1 seeds have slots 1-2 only; desktop Bank_Ledr posts charges to slot 3 (Ac_Ledr.cs:585-610, the `C.SR_NO = 3` leg). Seed slot 3 (verify the desktop template's charges account). | Mac QA 1 Dec | S | WP-V1 (follow-up) |
| [ ] B118 | Bank Payment single-line: after a cheque save, Chq Ac Name, Bank Name and PAN stay filled and the next party pick fills the payee only when empty, so the next cheque carries the old payee. Desktop clears every box after save (TR_CASH.cs:2609-2619) and always sets the payee on a BANK PAY party pick (:2297-2300). | Mac QA 1 Dec | S | WP-V1 (follow-up) |
| [ ] B119 | **Sales: Oth Amt is left out of the on-screen line and bill totals** but the server saves it — SL/00008 showed Total 23,564 / Balance Due 3,514, saved 23,770 / outstanding 3,720. The preview reads a hidden field instead of the grid cell (`sales/page.tsx:381-399` vs `:716`). Desktop adds it into the line amount (TR_SALE.cs:11548). **High.** | Mac QA 1 Dec | S | WP-T3 |
| [ ] B120 | **Sales: Making/g is charged on net weight although the company labour type is Gross**: 450/g on 6.75 g gross = ₹3,037.50 on the desktop, web charged ₹2,970 and wrote LBR_TYPE 'N' (`lineRecalc.ts:296-304` forces 'N' for typed making). Desktop: a new line takes the company labour type `MsLbrType` (TR_SALE.cs:9135) and computes by it (:11104). **High.** | Mac QA 1 Dec | S | WP-T3 |
| [ ] B121 | **Enter on the shared voucher Date box does nothing**, so keyboard entry stops at the date on Sales, Purchase and the other screens using the shell: `VoucherChrome.tsx:108` renders DesktopDateInput without `onAdvance` (DesktopDateInput.tsx:51, :135). Desktop moves on from the date (TR_SALE.cs:17136-17160). **High.** | Mac QA 1 Dec | S | WP-A2 (follow-up) |
| [ ] B122 | **After Save, Sales and Purchase keep the saved bill loaded in edit mode** — no clear, no next voucher number, no print; the next keystrokes edit the saved bill. Desktop: CLEAR_DATA then BtnPrint_Click (TR_SALE.cs:16263-16264; TR_PURC.cs:13777-13778). **High.** | Mac QA 1 Dec | S | WP-T3, WP-T1 |
| [ ] B123 | Tag Opening: Enter on the Book box submits a save (five POSTs, a 400) instead of moving on (desktop TR_TAG_OPBL.cs:11913-11930). | Mac QA 1 Dec | S | WP-M2 |
| [ ] B124 | Tag Opening: generated tag numbers use the first letters of the item code (`stockVoucherLifecycle.ts:520`), e.g. Q5G000015 instead of the desktop's product-based prefix; BAR_DETL PR_CODE, TAG_TYPE, RATE_TYPE stay blank and TAG_SRNO 0. Desktop: TR_TAG_OPBL.cs:9777-9784, :11066-11070. | Mac QA 1 Dec | S | WP-M2 |
| [ ] B125 | **New year after Balance TrFr: Stock Report is empty** — it reads only the session year's stock rows (`reports/stockReport/sql.ts:99`) and the carried item openings are not posted to stock, while Tag Stock still shows the open tags. Desktop posts the openings to stock (Ac_Stock.cs:11-17), so the new year opens with them. **High.** | Mac QA 1 Dec | S | WP-C1F |
| [ ] B126 | New year: Account Summary still shows last year's income/expense accounts (SALES A/C 6,72,871 Cr, PURCHASE A/C 2,48,073 Dr). Desktop carries only balance-sheet accounts (BtmSchm.cs:2768-2785) and the new year starts them at zero (MS_YEAR.cs:1403-1406). | Mac QA 1 Dec | S | WP-C1F |
| [ ] B127 | **B32 partial (merged in #354):** only Item Pr/Gr Code are `required`; other mandatory pickers (Purchase party `purchase/page.tsx:440`, Purchase item `PurchaseEntryForm.tsx:563`, Sales/Receipt/Sales Order party) move on from a blank code instead of opening help (desktop TR_PURC.cs:14625-14630, MS_ITEM.cs:3081-3101); LookupPicker's blank-Enter branch (~268-274) does not move focus, so optional cells outside a form keep the cursor; no case for the Purchase tag cell. | Mac QA 1 Dec | S | WP-X2F |
| [ ] B128 | **Sales with a bill discount: GST returns contradict the bills.** TAX_DATA.NET_AMT is stored after the discount and DISC_AMT holds the discount again, so GSTR-1 B2CS and HSN disagree with the vouchers (B2CS 485,545 vs 487,045 taxable; HSN 629,789 / 18,893.68 vs 628,289 / 18,848.67). Desktop copies the pre-discount SL_DATA.NET_AMT and DISC_AMT into TAX_DATA (Ac_Tax.cs:92-96) and B2CS subtracts once (RP_GST.cs:2679-2683); after save it spreads header tax and discount to SL_DETL.IT_TAX_AMT / IT_DISC_AMT (TR_SALE.cs:16138-16158, :16168-16187) and HSN uses item amount − item discount (RP_GST.cs:2718-2720, :2945-2964). **High** (statutory returns). | Mac QA 1 Dec | S | WP-T3, WP-R3 |
| [ ] B129 | WP-T4 follow-up (#360 merged with the review open): **Tour Sale now runs the Wh Sales approval/order link updates** — `rateCut.ts:1997-1999` sets `links` for every non-bullion workflow including bookGuard 'tour-sale' (`tourSale.ts:19,27`); limit it to 'wholesale-sale'. Also: the approval import changes approval rows for any APR ISU book (desktop only book 018, TR_WH_SALE.cs:13343, :13573) and the quotation import lists any book (desktop 434, :17436-17441); `rateCut.ts:2001` still defaults the date with `new Date()`. Rows B05, G11, G13 are partly done (see the review on #360). | Mac QA 1 Dec | S | WP-T4 (follow-up) |
| [ ] B42 | **Purchase Return ledger is not Purc_Rtn_Ledr's layout**, so Data Refresh can only check web returns, never rebuild a desktop one (WP-D1). The web posts one party leg, per-group expense legs prorated over net less discount, and tender pairs, numbered 51, 52, … (`buildPurchaseReturnLedger`, `receiptLegs`; posting.ts reserved band) with `HD_VCH_NO` '00000' and `MAIN_USER` null. Desktop Purc_Rtn_Ledr (Ac_Ledr.cs:481-564) keys the party leg `01`, one leg per line `STR(SR_NO)+'10'` (book ITM_TYPE 'A') or `12`/`13` from slot 1/4, tax `14`, TCS `15`, cheque `16/17`, card `18/19`, cash `20/21`, kasar `22/23`, round-off `24`, fine `25-27`, each copying the header's `HD_VCH_NO` and `MAIN_USER`. Align the writer with the desktop (money first, then keys), then replay. Data Refresh lists a discounted return unverified until then: Purc_Rtn_GST writes the pre-discount `NET_AMT` with `DISC_AMT` and a separate '00' discount row (Ac_Tax.cs:233-244), the web the taxable value after discount (see B128). | WP-D1 1 Dec | S–M | WP-T1 (follow-up) |
| [ ] B43 | **Sales Return ledger is not SaleReturn_Ledr's layout, and the GST register is written on non-tax books.** Desktop SaleReturn_Ledr (Ac_Ledr.cs:1321-1396) posts each line as a pair `01`+STR(SR_NO) / `02`+STR(SR_NO) (party Cr, SALE_AC Dr), tax `12/13`, refund cheque `16/17`, card `20/21`, cash `24/25`, kasar `28/29` from the `RTN_*` columns, with `HD_VCH_NO` and `MAIN_USER`; the web (`buildReturnLedger`, `payoutLegs`) posts per-group income legs, one party leg and tender pairs numbered 51+ with `HD_VCH_NO` '00000'. Sales_Rtn_GST writes TAX_DATA only for `BOOK_TYPE 'T'` (Ac_Tax.cs:183-201); `createSaleReturn` writes it on every book (`salesReturn.ts` taxRows; the Sales Return twin of B24/B101). Its CGST/SGST rows carry `RTN_NET_AMT` before discount, `DISC_AMT` 0 and `RTN_TOT_AMT` (Ac_Tax.cs:191-199), its IGST row `TOT_AMT` from the sale side (:183), with a '00' discount row (:187) and no IGST/discount rows on books 099/199 (:183-187); the web writes the taxable value after discount on every book (see B128). Data Refresh lists discounted, taxed interstate and taxed 099/199 returns unverified until then. | WP-D1 1 Dec | S–M | WP-T2 (follow-up) |

---

## 6. UI/UX inconsistencies and glitches

These are what the owner saw in the demo. They are about the operator's experience, so they are verified by eye at
1366×768 against the desktop screen, not only by tests.

| ID      | Item                                                                                                                                                                                                                                                                                                                                                                                                                      | Evidence                                                        | Size                            | WP                    |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------- | --------------------- |
| [x] U01 | Browser suite and demos run as edition **All**: the operator sees ~247 menus (Accounts, Customers, Metal Rates, Designs, Diamonds, …) instead of the 49 Lite menus. Seed/run a **Lite** tenant for demos and for a Lite browser pass.                                                                                                                                                                                     | probe screenshots; `lib/editionNav.ts`, `lib/liteMenus.ts`      | S                               | WP-A1                 |
| [ ] U02 | **Transaction screens do not fit 1366×768.** *(Shared part done in WP-A2: compact header, bottom bar, one-row F-key strip; Sales shows 0 controls past the edge. Per-screen overflow stays with each lane.)* Sales and Purchase: a 3-row F-key button bar (~130 px) plus header push the items grid to the bottom; the operator sees ~1 item row. Controls past the right edge on Sales Order (22), Wh Sales (17), Approval Rtn (11), Approval Isu (9), Purchase (9), Party Opening (7), Tag Cancel (7), Stock Adjust (5), Item Opening (2), Sales, Tag Opening, Only Tag Entry (1 each). | probe.json; screenshots 38, 40, 41, 43, 07, 08                  | M (shared shell) + S per screen | WP-A2, then each lane |
| [x] U03 | **No initial focus.** *(WP-A2: GlobalFormKeys focuses the editable Voucher No box, or a field marked `data-initial-focus`, on every screen.)* Every desktop voucher form puts the cursor in **Voucher No** on load (`CurActCtrl = tVchNo`, e.g. TR_SALE.cs:13989, TR_PURC.cs:11891, TR_CASH.cs:2601; `_Activated` re-focuses it, TR_CASH.cs:3402) and in the date when a voucher is opened from a list. No web voucher screen sets focus.                                                                                                         | verified 30 Nov                                                 | S shared + S per screen         | WP-A2                 |
| [ ] U04 | **Action bar.** *(Shared part done in WP-A2: VoucherChrome bar at the bottom with Alt+P/S/C/D/X via `data-mnemonic`; screens with their own bars adopt it in their lane.)* The desktop bar is Print, Save, Cancel, Delete, Exit with Alt mnemonics `&Print &Save &Cancel &Delete E&xit` on every voucher form (TR_SALE.cs:4877-4936). Web `VoucherChrome.tsx:154-199` has the order but no access keys; screens with their own bars (Sales Order, Sales Return, Wholesale, Payment, Approval) differ in order and position. One bar, Alt+P/S/C/D/X, everywhere.                      | verified 30 Nov                                                 | M shared                        | WP-A2                 |
| [x] U05 | *(WP-A2: title above the header band, action bar at the bottom.)* Sales/Purchase: the screen title sits between header fields (below VCH NO row), Save sits above the form.                                                                                                                                                                                                                                                                                                                 | screenshots 38, 41                                              | S                               | WP-A2                 |
| [ ] U06 | Approval Isu/Rtn header: Book box overlaps the date, inline labels ("LOCATION") break the label-above pattern.                                                                                                                                                                                                                                                                                                            | screenshot 07                                                   | S                               | WP-V3                 |
| [ ] U07 | **Report default dates.** Desktop: Ledger From = year opening, To = today (RP_LEDR.cs:4595); Purchase Rpt From = year opening (RP_ALL.cs:7175-7203); Stock, GST, HUID, Sales, Order, Approval already match. Web: Ledger opens blank (`useAccountLedger.ts:44`), Purchase Report today/today (`usePurchaseReport.ts:60`); Cash Bank has no dates (B02).                                                                   | verified 30 Nov                                                 | S                               | WP-R1 / WP-R2         |
| [ ] U08 | Date entry is mixed: *(Shared part done in WP-A2: VoucherChrome uses the typed DesktopDateInput; screens with their own date fields switch in their lane.)* native date pickers (dd/mm/yyyy) on vouchers, typed DD/MM/YY on Party. Use one typed date control with the desktop's Enter flow.                                                                                                                                                                                                                                                                     | screenshots 10, 41                                              | M shared                        | WP-A2                 |
| [x] U09 | *(WP-A2: one compact strip.)* The global F-key bar duplicates the desktop's MDI shortcuts as large buttons on every transaction screen. Keep the keys, show them compactly (status-bar strip or a "?" overlay).                                                                                                                                                                                                                                         | screenshots 38, 41                                              | S                               | WP-A2                 |
| [x] U10 | Account balance label (desktop LOpAmt) missing on Contra, Fine Jv (fine balance), Order Cancel; Cash/Bank shows it only in single-party mode and not as of the voucher date.                                                                                                                                                                                                                                              | TR_CONTRA.cs:1975-1990; TR_SL_ORD_ADJ.cs:2674                   | S each                          | WP-V2                 |
| [x] U11 | Print copy labels (CUSTOMER COPY / ACCOUNT COPY) cannot be chosen in the UI although the API accepts `copy`.                                                                                                                                                                                                                                                                                                              | TR_CASH.cs:3283-3300                                            | S                               | WP-V1                 |
| [x] U12 | Daily Rate: no "You Have No Print Rights....." text (generic 403); no "Error Found: … Click Ok to Exit." on save failure.                                                                                                                                                                                                                                                                                                 | MS_RATE.cs:1839, :2024                                          | S                               | WP-M1                 |
| [ ] U13 | Desktop message texts missing in several places: Tag Cancel edit refusal "This TagNo Has No Tag Id…" and stone-row "Record is Deleted....", Purchase delete wording, Party Opening Data Type C refusal.                                                                                                                                                                                                                   | TR_TAG_CAN.cs:5002, :2014; TR_PURC.cs:13849; TR_AC_OPBL.cs:2652 | S                               | lanes                 |
| [ ] U14 | F1 keys missing: narration help and edit-mode "user request" (Purchase, Purchase Rtn, Sales Order), date F1 → UT_USER_REQUEST (Tag Opening), voucher-number keys (Sales Return, Hallmark Sale), design-column F1 (Sales Order), West % F1 (Wh Sales; done in WP-T4 with Touch and Lbr Rate, TR_WH_SALE.cs:10345-10382).                                                                                                                                                                     | audits                                                          | S each                          | lanes                 |
| [ ] U15 | Approval Isu/Rtn: no voucher navigation (F1 list, Up/Down, First/Last) and no approval list API.                                                                                                                                                                                                                                                                                                                          | TR_APR_ISU.cs:6906, :7188                                       | S–M                             | WP-V3                 |
| [x] U16 | Order Cancel F1 voucher list should show party, description, user, OrdAmt, PaidAmt like the desktop.                                                                                                                                                                                                                                                                                                                      | BtnF1_Click                                                     | S                               | WP-V2                 |
| [ ] U17 | Only Tag Entry header should show stock item, name, pcs, net, gross (desktop :10303-10326).                                                                                                                                                                                                                                                                                                                               | page.tsx:698-701                                                | S                               | WP-M2                 |
| [ ] U18 | Tag Opening Enter on the last cell should auto-save / auto-print the row when the settings say so (`autoSave`, `autoRowPrint` declared but unused).                                                                                                                                                                                                                                                                       | TR_TAG_OPBL.cs:9105-9114; page.tsx:59-60                        | S–M                             | WP-M2                 |
| [x] U19 | Year Create: after creating a year the session stays in the old year (Q11).                                                                                                                                                                                                                                                                                                                                               | MS_YEAR.cs:1361-1397                                            | S                               | WP-C1                 |
| [ ] U20 | Sales Return: no print prompt after save.                                                                                                                                                                                                                                                                                                                                                                                 | TR_SALE_RTN.cs:13598                                            | S                               | WP-T2                 |
| [ ] U21 | Item Type combo (Gold/Silver/All print type) missing on Tag Opening (TR_TAG_OPBL.cs:10137). (Tag Print's Print Type/RFID are registration-specific, not Lite — not a gap.)                                                                                                                                                                                                                                                | audit                                                           | S                               | WP-M2                 |
| [x] U22 | Party Opening has no Print button (desktop Print only checks rights and shows the no-rights message).                                                                                                                                                                                                                                                                                                                     | TR_AC_OPBL.cs:2631                                              | S                               | WP-M1                 |
| [x] U23 | Test portability: `tag-print.keyboard.combo-set` presses End on a select, which macOS Chromium ignores; passes on Linux/Windows. Make the case platform-neutral.                                                                                                                                                                                                                                                          | rerun log                                                       | S                               | WP-A1                 |
| [x] U24 | Load-sensitive browser cases: Sales Report download (open); `company-open.journey.open-then-dashboard` navigation timeout (failed on main after #328 and on #331, passed on re-run). Fixed in #329: Purchase Return print cases picked a Recent-vouchers row by text, which resolved to voucher 00001's Print link once 13+ returns existed (after the Purchase Report module); they now select the row whose Vch cell equals the number.                                                                                                          | full-web log; CI #329                                           | S                               | WP-A1                 |
| [ ] U25 | **Columns the web fills that the real 2024-25 data leaves empty**: SL_DETL `ITM_CGST_AMT`/`ITM_SGST_AMT` (TR_SALE never writes them), line `TAX_PRC` (0 on the desktop, 3 on the web, 93 sale and 9 purchase lines), `RATE_WITH` ('' vs 'N'), SL_DATA `LBR_AMT`/`OTH_AMT`, SL_DETL `TBL_CODE`, SL_ORD_DETL `TAG_NO`, MAIN_STOCK `ITM_LOT` (NULL vs ''). Check each against the current desktop source: align when the source writes something else, otherwise record as a web addition in `desktop-adaptations.md`. | replay 30 Nov | S | WP-T3 (sales), WP-T1 (purchase) |
| [x] U26 | Sidebar highlights two menus at once (Cash Received and Bank Received on `/txn/receipt?mode=BANK`): the active match ignores the query string. | business test 1 Dec | S | WP-X2 |
| [x] U27 | F1/Enter help on Party (and other masters) opens as an inline table below the form, scrolling the page, instead of a dialog over the field (MS_HELP). | business test 1 Dec | S | WP-X2 |
| [x] U28 | LookupPicker dropdown is as narrow as its code box (66 px on Item Pr Code): names wrap one word per line. Desktop help is a wide dialog with per-call column widths (ColWidth). | business test 1 Dec | S | WP-X2 |
| [ ] U29 | Fine column formats inconsistently on Tag Opening (4.6 vs 3.496); desktop uses `0.000` for weights and fine everywhere. | business test 1 Dec | S | WP-M2 |
| [x] U30 | Party balance banner shows `₹0 Dr` for a party whose ledger balance is 0.20 Cr after a rounded sale: small balances are rounded away and the side is wrong. | business test 1 Dec | S | WP-X2 |
| [ ] U31 | Developer wording shown to operators: "Stones / components — item line 1 — TR_PURC / MSG_IDTL (34 cols) + MSG_PR_IDTL (25 cols)", "Desktop posting accounts and flags", "Item row 1 desktop fields", "Tag row 1 desktop fields", "Full grid (56 more columns)", "Tag Opening Balance — barcoded opening stock (Tag No auto-generates when blank)". Use the desktop's captions. | business test 1 Dec | S | each lane, its screen |
| [ ] U100 | Save refusals appear below the fold: Sales ("at least one line item is required"), Sales Return and others render the message under the items grid, off screen at 1366×768, with nothing at the top where the operator is. Desktop shows a MsgBox in front of the form. Show it in the shared shell (and use the desktop texts). | Mac QA 1 Dec | S | WP-A2 (follow-up) |
| [ ] U101 | The compact F-key strip (WP-A2) overflows to the right and is clipped ("Ctrl+F5 Bill-") on Sales, Books and others at 1512 px; more at 1366. | Mac QA 1 Dec | S | WP-A2 (follow-up) |
| [ ] U102 | One Save per screen: Sales and Purchase still show two (bottom Save + "Save Invoice" / "Save Purchase"); most vouchers keep their own differently named button ("Save Receipt", "Save Payment", "Save Contra", "Save Fine JV", "Save Order Cancel", "Save Return", "Save Sales Order", "Load Opening Stock") instead of the shared bar (U04). | Mac QA 1 Dec | S | each lane, its screen |
| [ ] U103 | Data Refresh and Data Backup show developer text to operators ("MS_UPDATE.cs:2338, :2675", "unproved full AcRefresh ledger rebuild", "builder graph", "classification-pending milestone item", "integrity-checked JSON company archive"). Use plain operator wording. | Mac QA 1 Dec | S | WP-D3 |
| [ ] U104 | U03 is ticked, but 5 screens still open with **no field focused** (1366×768 probe): Sales Return, Sales Order, Wh Sales, Party Opening, Daily Rate (its page tries to focus the date, `daily-rate/page.tsx:159`, but nothing has focus after load). *(WP-T4: Wh Sales done, TR_WH_SALE.cs:12176.)* Desktop focuses Voucher No (Rate Master: the date, MS_RATE.cs:1749). Party Opening (Party Code, TR_AC_OPBL.cs:2248) and Daily Rate (Vch Date) done (WP-M1F), also when the sidebar link holds the focus; Sales Return and Sales Order remain. | Mac QA 1 Dec | S | WP-T2, WP-T3, WP-T4, WP-M1 |
| [ ] U105 | Purchase Rtn at 1366×768: the Bill No input is painted over the original-purchase **Import** button, which cannot be clicked (hit-test returns the input). Desktop keeps the Purc Bill field and its F1 help button separate (TR_KR_ISU.cs:4479-4484, :6843-6876). | Mac QA 1 Dec | S | WP-T1 |
| [ ] U106 | Purchase Rpt: the desktop's report buttons and Cancel/Exit flow are replaced by one dropdown and Run. | Mac QA 1 Dec | S | WP-R2 |
| [ ] U107 | Contra / Fine Jv keep lowercase and apostrophes in narrations (CONTRA_DATA, AC_DATA, ROJ_MEL_DATA, REMARK_DATA); the desktop form upper-cases every key and drops the apostrophe (TR_CONTRA.cs:2621-2633). | Mac QA 1 Dec | S | WP-V2 (follow-up) |
| [ ] U108 | Fine Jv keyboard: Enter on Item Type stays there (desktop enters grid row 1, TR_CONTRA.cs:3419-3429); Enter from row-2 Fine leaves the grid instead of traversing the counterpart cell and appending the next account (:2032-2075); row-2 Cr/Dr stays editable (desktop read-only after row 1, :1625-1631). | Mac QA 1 Dec | S | WP-V2 (follow-up) |
| [x] U109 | Party Opening keyboard: the tab order goes Party Code → opening heads → bills (desktop enters the bill grid first, TR_AC_OPBL.cs:3016-3030); Enter on the last Cr/Dr adds a row but leaves focus on the old row (desktop moves to the new row's VchNo, :3111-3122). Done (WP-M1F): the grid sits under Party Code, Enter in the code enters it, Enter on a blank VchNo goes to Opening Amount, Enter on Amount reaches Cr/Dr (it skipped it), and the new row's VchNo takes the cursor. | Mac QA 1 Dec | S | WP-M1 (follow-up) |
| [ ] U110 | Only Tag Entry blank Save says "tag opening requires at least one tag line" before the desktop's "Stock item code Insert First..." (TR_TAG_OPBL.cs:10813-10819); the line message is not a desktop text. | Mac QA 1 Dec | S | WP-M2 |
| [x] U111 | Address master at 1366×768: Print/Save/Cancel/Delete/Exit sit below the viewport inside an inner scroll area (y 802-834). Desktop keeps them in the bottom panel PnlBotam (MS_ADD_MAST.cs:2960-3018). Done (WP-M1F): the shared action bar, fixed to the bottom, with Alt+P/S/C/D/X; see desktop-adaptations.md. | Mac QA 1 Dec | S | WP-M1 (follow-up) |
| [x] U112 | Shared initial focus: `GlobalFormKeys.tsx:46` takes focus only when it is free; after a sidebar click the nav link holds it, so `data-initial-focus` is skipped and screens add their own mount focus (Daily Rate, Party Opening in #349). Treat focus on a nav link as free; then U104's other screens need only `data-initial-focus`. | Mac QA 1 Dec | S | WP-X2 |
| [x] U113 | LookupPicker opens its list on F1 even when read-only (`LookupPicker.tsx:214-218`); screens swap in a plain input to lock a code (PartyCodeBox, #349). F1 must do nothing on a read-only picker. | Mac QA 1 Dec | S | WP-X2 |
| [ ] U114 | Ledger Report "Closing Amt" tile shows a Dr balance as a negative number (-40,000.00) while the grid says 40,000.00 Dr; desktop labels Cr/Dr (RP_LEDR.cs:7038-7042). | Mac QA scenarios 1 Dec | S | WP-R1 |
| [ ] U115 | Ledger Detail's Remark column joins every remark of the voucher, other parties' lines too; desktop shows the voucher's first remark (RP_LEDR.cs:6894, :7178-7181). | Mac QA 1 Dec | S | WP-R1 |
| [ ] U116 | Cash/Bank: focus is lost after Save; desktop writes the next number into Voucher No and focuses it (TR_CASH.cs:2674-2683, :2738). | Mac QA 1 Dec | S | WP-V1 (follow-up) |
| [ ] U117 | Single-line Bank Received/Payment in BANK mode has no Chq No, Clearing Date or Charges, and a BANK-mode voucher reopens as CHEQUE; the desktop bank layout always has these columns (TR_CASH.cs:1754-1772). | Mac QA 1 Dec | S | WP-V1 (follow-up) |
| [ ] U118 | Sales: Enter on Party goes to Apr No and then stays in the approval search box; desktop goes on to the grid's Tag cell (TR_SALE.cs:17835-17843). | Mac QA 1 Dec | S | WP-T3 |
| [ ] U119 | Sales delete: prompt reads "Delete voucher 00009?" (not the desktop text), no "Delete Success." and focus is lost afterwards (TR_SALE.cs:16299-16392). | Mac QA 1 Dec | S | WP-T3 |
| [ ] U120 | Sales item grid: 18 headers over 16 cells, so "Total" and "Fine" sit over the wrong columns. | Mac QA 1 Dec | S | WP-T3 |
| [ ] U121 | (verify) Sales UPI row: typing the account code does not fill the account name. | Mac QA 1 Dec | S | WP-T3 |
| [ ] U122 | Cash/Bank delete refused by the lock date shows "PeriodLockValidationError" instead of the desktop text (`PaymentForm.tsx:238`; TR_CASH.cs:3207-3209), and delete asks for confirmation before the lock check (desktop checks the lock first, TR_SALE.cs:16306-16316, TR_CASH.cs:3207-3216). | Mac QA 1 Dec | S | WP-V1F |
| [ ] U123 | Lock Date box: after Enter focus leaves the box and a rejected date stays; desktop clears to the blank mask and keeps focus (DC_Main.cs:1640-1678). | Mac QA 1 Dec | S | WP-C1F |
| [ ] U124 | Year Create opens with year and dates blank and the Start Month box visible; desktop fills the next year and 01/04–31/03 and hides the month box (MS_YEAR.cs:883, :917-919, :1035-1047). (verify) Book lists sort by code; desktop by name (DC_Main.cs:1495-1503). | Mac QA 1 Dec | S | WP-C1F |
| [ ] U125 | **X06/U27 partial (merged in #354):** HelpDialog is used only on Party master; Address master (`addresses/page.tsx:613`) and Tag Print (`tag-print/page.tsx:996-1020`) keep the inline single-column help, and LookupPicker F1 (~100 call sites) still opens the type-ahead list; Left/Right clears the text but leaves the grid filtered (desktop clearing the text restores all rows, MS_HELP.cs:2164, :2172, :1354, :1717-1720). | Mac QA 1 Dec | M | WP-X2F |
| [ ] U126 | Sales Report, Approval Rpt and Order Report: data cells flex-wrap out from under their column headers. | Mac QA 1 Dec | S | WP-R2 |
| [ ] U127 | Order Report: mnemonic markers print literally and the Alt shortcuts do nothing. | Mac QA 1 Dec | S | WP-R2 |
| [ ] U128 | Tag Stock (Lite): shows a Location filter that is not available in Lite and leaks the code "scope-mismatch". | Mac QA 1 Dec | S | WP-R1 |
| [ ] U129 | Stock Report opens without focus on From (desktop focuses the from-date). | Mac QA 1 Dec | S | WP-R1 |

---

## 7. Functional gaps by menu (not bugs: the desktop does something the web does not)

Each row is one closable item. "Lane" is the work package in §9.

### 7.1 Transactions (Sales, Purchase, orders)

| ID      | Menu                | Gap                                                                                                                                                                                                                     | Size | Lane          |
| ------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ------------- |
| [ ] G01 | Purchase            | Employee code field, prefill from user (MsEmpAsUser), mandatory check                                                                                                                                                   | S–M  | WP-T1         |
| [x] G02 | Purchase            | Save refusals: date outside year, company type B (Q12), cheque/card without bank                                                                                                                                        | S    | WP-X1         |
| [ ] G03 | Purchase            | OLD ITEM SALES: "save without party fine?" prompt; HM-form refusal                                                                                                                                                      | S    | WP-T1         |
| [ ] G04 | Purchase            | Print variants: PurcBillA4, PurcBillA4Gst, OldItmSaleVch, KrRecVch; duplicate print                                                                                                                                     | M    | WP-P1         |
| [ ] G05 | Purchase Rtn        | Employee code prefill/help/mandatory; year and type-B refusals (year and type-B refusals done in WP-X1; the employee field and its mandatory check remain)                                                                                                                                                          | S    | WP-T1 / WP-X1 |
| [ ] G06 | Sales Order         | Linked URD purchase from old gold on a 'T' book (D2); delete removes linked purchase                                                                                                                                    | M    | WP-T3         |
| [ ] G07 | Sales Order         | Employee field + mandatory; cash received limit; type B; last-year confirm (Q14) (employee-mandatory, type-B and after-closing refusals done in WP-X1; cash limit and the Q14 confirmation remain)                                                                                                                                        | S    | WP-T3         |
| [ ] G08 | Sales Order         | Order print: old-item (SL_PR_DETL) section                                                                                                                                                                              | S    | WP-P1         |
| [x] G09 | Sales               | Year-range refusal (sales.ts never calls assertFiscalDateTx); type B                                                                                                                                                    | S    | WP-X1         |
| [ ] G10 | Sales Return        | Print variants SalesRtnA4Gst / SalesRtnA4 (after B03)                                                                                                                                                                   | M    | WP-P1         |
| [x] G11 | Wh Sales            | Import approval-issued tags (IsuNo, F1 AprTag, "All Approval Tag … Import?", APR_DETL/BAR_DETL updates)                                                                                                                 | M    | WP-T4         |
| [x] G12 | Wh Sales            | Order-reserved tags F1 list                                                                                                                                                                                             | S–M  | WP-T4         |
| [x] G13 | Wh Sales            | Import from Wh Quotation (BtnQtion)                                                                                                                                                                                     | M    | WP-T4         |
| [ ] G14 | Wh Sales            | Print file choice: `PrintVchSet()` fills `cboPrintfile` from PRINT_MAST on load and prints that layout (TR_WH_SALE.cs:11929-11990, :13751-13805); web prints a fixed HTML. Reuse `salePrintChoice.ts`. Duplicate print. | S–M  | WP-P1         |
| [ ] G15 | Hallmark Sale (D14) | Linked Gold/Silver URD purchase from old gold                                                                                                                                                                           | M    | WP-T5         |
| [ ] G16 | Hallmark Sale       | Totals rows: Order Amt, Old Silver, Scheme, Cash Paid, Kasar, Os; UPI and credit-note grids; approval import                                                                                                            | M    | WP-T5         |
| [ ] G17 | Hallmark Sale       | Print choice (RtlHuidPrint / cboPrintfile), print-rights gate                                                                                                                                                           | S    | WP-T5         |
| [ ] G18 | Sales Order (D16)   | Rate-cut postings: one-sided day-book 07 / ledger key 11 against 00008 exactly as the desktop (#269)                                                                                                                    | M    | WP-T3         |
| [ ] G100 | Purchase Rtn | Importing an original purchase skips the desktop's Yes/No confirmation before it fills the grid. | S | WP-T1 |

### 7.2 Cash, bank, contra, stock and approval vouchers

| ID      | Menu                               | Gap                                                                                                                                                                                  | Size | Lane  |
| ------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- | ----- |
| [x] G20 | Bank Received / Payment            | Per-row Chq No, Clearing Dt, Charges, Kasar, Remark in the grid (API already supports them)                                                                                          | M    | WP-V1 |
| [x] G21 | Cash/Bank                          | Saved-voucher cheque print (ChqPrint<book>) after reopening                                                                                                                          | S    | WP-V1 |
| [x] G22 | Cash/Bank, Contra, stock, approval | Per-voucher USER_UPDATE / USER_DELETE override (only sales honour it)                                                                                                                | M    | WP-X1 |
| [x] G23 | Contra, Fine Jv                    | RE_TRFR data-transfer flag                                                                                                                                                           | S    | WP-V2 |
| [x] G24 | Fine Jv                            | Reopen of a both-sides row 1: desktop shows Sum CrFine and Sum DrFine separately (TR_CONTRA.cs:2467, :2500-2513); web shows the net on one side (`fineJv.ts:612-621`). Display only. | S    | WP-V2 |
| [ ] G25 | Approval Isu/Rtn                   | Image capture panel (save/capture/delete with messages)                                                                                                                              | M    | WP-V3 |
| [ ] G26 | Approval Isu                       | Excel export (btnExel)                                                                                                                                                               | S    | WP-V3 |
| [ ] G27 | Approval Rtn                       | Pending-issue picker with Issued / Adjusted / Balance                                                                                                                                | M    | WP-V3 |
| [ ] G28 | Approval Rtn                       | Tag-scan return across a party's issues; "All Item In This Voucher Import?" Yes/No                                                                                                   | M–L  | WP-V3 |
| [ ] G29 | Tag Print                          | Crystal label positions/fonts; physical printer acceptance (K03)                                                                                                                     | M    | WP-P1 |
| [x] G60 | Cash Received / Payment (single-line) | No narration box in single-line mode (only multi-line rows have Remark). Desktop TR_CASH always carries the row description CASH_DATA.IT_DESC (kept even in DELETE_DATA, TR_CASH.cs:3217); receipts saved in single mode have none. | S | WP-V1 |
| [ ] G101 | Cash/Bank, Fine Jv | Save does not start the print: desktop clears and calls BtnPrint_Click after every save (TR_CASH.cs:3098-3104; TR_CONTRA.cs:2897-2903), then applies print rights and print/preview settings. Contra already does. *(Cash/Bank done in WP-V1: the save shows the voucher print in the page; Fine Jv remains with WP-V2F.)* | S | WP-V1, WP-V2 (follow-up) |
| [x] G102 | Cash/Bank | CASH_DATA has no RE_TRFR column and the writer sets only DATA_TRFR (`cashBank.ts:468-496`); desktop writes RE_TRFR 'Y' when a transferred voucher is reopened and saved, else 'N' (TR_CASH.cs:3051-3058). (G23 covers Contra/Fine Jv.) | S | WP-V1 |

### 7.3 Masters, openings and tags

| ID      | Menu                                 | Gap                                                                                                                                                              | Size         | Lane          |
| ------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------- |
| [ ] G30 | Party, Address, Employee, Tax, Group | Master prints (AcMast, PartyMast, EmpMast, TaxMast, GroupMast) as web layouts from the desktop report queries (D8)                                               | M (all five) | WP-P1         |
| [x] G31 | Party                                | Not a gap: City/Mobile checks are for named registrations only (MS_ACCT.cs:7668, :7680); the general mobile rule is ported.                                      | —            | —             |
| [x] G32 | Employee                             | F1 account help can create a new account (Q13)                                                                                                                   | S            | WP-M1         |
| [x] G33 | Group, Tax                           | N58: company setup seeds no tax/group help accounts (seeding, not the screens)                                                                                   | M            | WP-M1         |
| [ ] G34 | Tag Opening / Only Tag Entry         | Employee and Narration (BAR_DATA.EMP_CODE, VCH_DESC)                                                                                                             | M            | WP-M2         |
| [ ] G35 | Tag Opening / Only Tag Entry         | Save refusals: invalid VchNo, company type B, employee mandatory (VchNo, type-B and after-closing refusals done in WP-X1; the employee check waits for G34's field, and the web still refuses a date before the year opening, which TR_TAG_OPBL.cs:10767 allows)                                                                                                 | S            | WP-M2 / WP-X1 |
| [x] G36 | Tag Opening                          | Not a gap: TR_TAG_OPBL has no F2/F3/F5/F6/F8 handlers (the numbers were decompiler line states). TAG_GEN moved to B20.                                           | —            | —             |
| [x] G37 | Item                                 | Not needed: the Data Import menu covers the hidden Ctrl+O Excel import (D7).                                                                                     | S            | —             |
| [x] G38 | Item Opening                         | Record the "this year's book 000 only" read in desktop-adaptations.md                                                                                            | S            | WP-M1         |
| [x] G39 | Party Opening (D15)                  | Location-wise contra opening (OpStk_Val, TR_AC_OPBL.cs:2246, :3314-3360): CONTRA_DATA book 017 JV + Contra_Ledr, run on every form load (:2246), with the confirmation when LOCT_MAST has >1 row. Done (WP-M1); see desktop-adaptations.md | M            | WP-M1         |
| [ ] G103 | Only Tag Entry / Tag Opening | No stones/components grid (MSG_IDTL, 41 columns, TR_TAG_OPBL.cs:3303-3308, :3980-4472) — the operator cannot enter the diamond/stone/labour rows that belong in BAR_IDTL (:11188-11287). Fix together with B112. | M | WP-M2 |
| [ ] G104 | Company setup / Sales | **New companies get no Gold/Silver URD purchase books and no tax ('T') purchase book, so old gold cannot be taken on a sale** — the Sales "Old Gold purchase…" only says "Create a Gold URD Purchase book… or choose one in Settings" (Settings is not a Lite menu). `seedCompany.ts:239-300` creates SL (T) but not 043/044; PR/PRT have a blank BOOK_TYPE. Desktop always creates and enables books 043/044 (MS_UPDATE.cs:24500-24520) and opens them from the sale (TR_SALE.cs:18993-19060; D2). Seed them (and the tax purchase book the desktop template has) for every new company. **High.** | S | WP-T3 |
| [ ] G105 | Sales | Ord No (advance): no pending-order F1 help and the open advance is not filled; desktop fills ADV_AMT minus already adjusted and opens a pending-orders list for an unknown number (TR_SALE.cs:7293-7356, help :7299). | S | WP-T3 |
| [ ] G106 | Sales print | (verify) The bill shows neither the customer's opening/closing balance (desktop passes OpAmt/ClAmt, TR_SALE.cs:16503-16507) nor the settlement lines (cash, card, order advance, kasar, balance due). The SalesBillHzGST.RPT layout is not in the repository; confirm the lines from the report fields. | S | WP-P1 |
| [ ] G107 | Sales | The grid has no LType / LbrAmt cells, so fixed, per-piece or per-kg labour cannot be entered (TR_SALE.cs:8850-8866). | S | WP-T3 |
| [ ] G108 | Sales | Employee not defaulted to 001; SL_DATA.EMP_CODE saved blank (desktop defaults it, TR_SALE.cs:14101-14114). | S | WP-T3 |

### 7.4 Company utilities

| ID      | Menu         | Gap                                                                                                                                                                                                                                             | Size | Lane         |
| ------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ------------ |
| [x] G40 | Company      | Lock Date (B11). (The data-type names panel is inert in Lite — not a gap.)                                                                                                                                                                      | S    | WP-C1        |
| [ ] G41 | Year Create  | Equivalent by design (web keeps all years, readers filter CO_YEAR); spot-check every Lite reader for a CO_YEAR filter in wave 4; record the desktop's Delete bug (MS_YEAR.cs:970-990) as not ported                                             | S–M  | WP-C1        |
| [ ] G42 | Balance TrFr | ITEM_MAST.AVG_* recompute before carry (verify next-year average touch); WP-23 Q4/Q6                                                                                                                                                            | M    | WP-C1        |
| [ ] G43 | Books        | BOOK_IDTL baselines for older families (needs the owner's database). Blank CUR_USE moved to B21.                                                                                                                                                | M    | WP-C1        |
| [x] G44 | User Create  | Menu Update (Q02); Data Reset Pwd (dormant)                                                                                                                                                                                                     | S    | WP-C1        |
| [ ] G45 | Data Refresh | Account families still missing: Sales Return, Purchase Return, Sales Order + order adjust, Schm/Schm_Adj, Oth_Purc, Labour, Tag_Split, Stk_InOut, OldSale, Approval, Wholesale, Order Cancel (each: shared builder + check + DB suite + replay) *(WP-D1: Purchase Return and Sales Return check only — preview, no Apply, B42/B43; real year 1 Dec: 0 purchase returns, 1 sales return unverified, 0 differ. The rest are WP-D2 and later.)* | L    | WP-D1, WP-D2 |
| [x] G46 | Data Refresh | Apply for Purchase (replay clean) and Sales (money identical; keys rewritten per D10) *(WP-D1; real-year replay rerun 1 Dec on Windows: Purchase 45 match, 6 unverified, 0 differ; Sales 189 differ in keys only, `sales-money.mjs` 189 same money; apply over a copy of that year: Sales 189 re-keyed then 189 match, ledger totals and 1,020 legs unchanged, 0 cleared legs, 476 BANK_RECONCILE rows none dangling; Purchase nothing to apply. Bank clearing follows a re-keyed leg, `restoreSaleClearingTx`)* | S    | WP-D1        |
| [ ] G47 | Data Refresh | Stock side (~75 Ac_Stock builders): check first, apply later                                                                                                                                                                                    | L    | WP-D3        |
| [ ] G48 | Data Refresh | Old Field classification; undo of an applied run                                                                                                                                                                                                | M    | WP-D3        |
| [ ] G49 | Data Import  | Real Lite Soft `.mdb` never tested (K02)                                                                                                                                                                                                        | S    | WP-C3        |

### 7.5 Reports

| ID      | Menu                               | Gap                                                                                                                                                                                          | Size | Lane  |
| ------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ----- |
| [ ] G50 | Ledger Report                      | UI sends only view/acCode/from/to/withZero/fineType; desktop filters Type, Ac Group, Khata, Ref by, City, Area, State, Balance Type, Opening Balance, Half Month, Gold Col (API parses most) | M    | WP-R1 |
| [ ] G51 | Ledger Report                      | Voucher zoom for all ~25 desktop voucher forms (only Fine Jv zooms); reuse the HUID zoomHandler                                                                                              | S–M  | WP-R1 |
| [ ] G52 | Ledger Report                      | In Out / Ac Sale / Ac Purc; fine prints Gold/Silver; voucher-wise summaries; JmaUdr; OP_LDR ageing union (WP-20 study gaps 1–8)                                                              | M–L  | WP-R1 |
| [ ] G53 | Sales Report                       | 7 of 13 buttons disabled: Sales Bill, Wh Sales, Cash/Bank Bill, Wh Summ, Emp WhSales, Counter Sales, Labour Work                                                                             | L    | WP-R2 |
| [ ] G54 | Sales / Order Report               | PDF output (grid/CSV/XLSX only today)                                                                                                                                                        | M    | WP-R2 |
| [ ] G55 | Stock Report                       | LC box; print content per dimension (D8); EMP ISU adjustment (verify)                                                                                                                        | S–M  | WP-R1 |
| [ ] G56 | Tag Stock                          | Counter print (CntrTagSumRpt / CntrTagStkRpt); Zero Tag Id and Tag Less 2 Time checks                                                                                                        | M    | WP-R1 |
| [ ] G57 | Gst Report                         | Statutory prints Gstr 1 / Gstr 2 / Gstr 3 (renderGstr1Doc exists, unused here)                                                                                                               | M    | WP-R3 |
| [ ] G58 | Purchase Rpt / Approval Rpt / HuId | Print content checks vs desktop report queries; Approval Rpt NULL-tag footer and decimals (Q08)                                                                                              | S    | WP-R2 |
| [ ] G59 | Replay oracle | Add a Rate Cut request builder to `web/apps/api/integration/replay/` (25 real vouchers are not replayable) and order Sales Order before the sales that adjust them (2 sales refused for a missing order) | M | WP-D2 |

### 7.6 Cross-cutting

| ID      | Gap                                                                                                                                                                                                                     | Size | Lane  |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ----- |
| [x] X01 | One shared "save guards" module for the desktop refusals repeated across forms: voucher date in the current year, company type B (Q12), employee code mandatory, cheque/card needs bank, current voucher number changed | S–M  | WP-X1 |
| [x] X02 | Per-voucher USER_UPDATE/USER_DELETE override everywhere (G22)                                                                                                                                                           | M    | WP-X1 |
| [ ] X03 | WhatsApp share button on voucher prints (D6), last                                                                                                                                                                      | S    | WP-P2 |
| [x] X04 | Consolidate every deliberate difference into `desktop-adaptations.md` (today it lists only Wh interest and Company reset; others are scattered in study notes)                                                          | S    | WP-A1 |
| [x] X05 | Update `menu-catalog.jsonl` gap texts that are stale (Year Create, User Create, Purchase, Sales Order, Wh Sales, Stock Report, Tag Stock, HuId, Approval Isu)                                                           | S    | WP-A1 |
| [x] X06 | One shared F1/Enter help with the desktop MS_HELP behaviour, used by every screen: a dialog over the field; search in the **current** column (Left/Right switch column and clear the text); with the default HELP_SERCH 'S' columns ending L/M keep the values that start with the text (`LIKE x%`, MS_HELP.cs:1778; `%x%` only in mode 'M', :1887, and after one registration's F1, :1672-1720), W a weight range (+0.3), others numeric `>=` (:1745-1815, :2162-2180). Today each screen has its own help and Party's group help searches only the code column, so "SUNDRY DEB" finds nothing. Includes B32, U27, U28. | M | WP-X2 |

---

## 8. Blockers (need something only the owner or the hardware can provide)

| ID  | Blocker                                                                                                                | What unblocks it                                                              | Affects                |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------- |
| K01 | Desktop print layouts for the five master prints, if more than the report query is wanted                              | D8 says query content is enough; only needed if the owner wants closer copies | G30                    |
| K02 | A Lite Soft `.mdb` sample for Data Import                                                                              | Owner provides one (sanitised)                                                | G49                    |
| K03 | Physical label printer for Tag Print acceptance                                                                        | A printer on the Windows machine                                              | G29                    |
| K04 | **Unblocked 1 Dec: the owner's laptop Win(2) runs the real desktop (Pro); side-by-side comparison per `orchestration/DESKTOP-COMPARE.md`.** **Deferred (owner, 1 Dec): the desktop app will not be run for now; the desktop source is the reference — findings cite file:line, unsettled points are marked (verify).** Desktop runtime on Windows for side-by-side keyboard/layout checks (Enter flow per cell, F-keys, focus after messages) | The new Windows machine with the desktop installed                            | wave 4 keyboard walk   |
| K05 | Sanitised real desktop backup (.BAK) for the cutover dry run (WP-53)                                                   | Owner                                                                         | readiness              |
| K06 | Repository is public while `SECURITY-NOTICE.md` requires private, and real desktop data files are in history           | Owner's call (said they will handle it)                                       | none of the build work |

---

## 9. Waves and work packages

Rules for parallel work: one WP = one Kiro session = one branch `agent/<wp-id>-<slug>` = one worktree = one PR.
WPs in the same wave touch **different files** (see "Owns"); shared hot spots are listed in §10.4. A WP that must
touch a file another live WP owns waits or is merged first.

### Wave −1 — the Windows machine works (main agent, ~1 hour)

Install and run the smoke test in [`SETUP-WINDOWS.md`](SETUP-WINDOWS.md) §1–§4. Any failure is fixed before wave 0
(the tooling fixes of PR #330 are already on `main`).

### Wave 0 — foundations (run first, 3 sessions, ~2 hours)

| WP    | Scope                                                                                                                                                                                                                                     | Owns                                                                  | Closes                                                                  |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| WP-A1 | Hygiene: Lite menu Purchase Rpt route; Lite-edition test tenant + a Lite browser pass and probe; adaptations doc consolidation; stale catalog texts; flaky/portable test fixes                                                            | `lib/liteMenus.ts`, test fixtures/harness, docs                       | B01, U01, U23, U24, X04, X05                                            |
| WP-A2 | Shared transaction shell for 1366×768: compact header band, grid gets the space, one bottom action bar (Print, Save, Cancel, Delete, Exit + Alt mnemonics), compact F-key strip, initial focus on the first field, one typed date control | `components/` shell/layout pieces, `FormKeys.tsx`, CSS                | U02 (shared part), U03, U04, U05, U08, U09 |
| WP-X1 | Shared save guards + per-voucher USER_UPDATE/DELETE override, adopted by every writer                                                                                                                                                     | new `modules/shared/saveGuards.ts`, writer call sites (one line each) | X01, X02, G02, G05 (refusals), G07 (refusals), G09, G22, G35 (refusals) |

WP-A2 lands before the screen lanes adopt it; lanes then switch their screen to the shell and fix their own
overflow (U02 per screen).

### Wave 1 — screens and writers (8–10 sessions in parallel)

| WP    | Scope                                                    | Owns                                                                                                 | Closes                                                           |
| ----- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| WP-T1 | Purchase + Purchase Rtn writers/screens                  | `modules/purchase/*`, `txn/purchase*`, `txn/purchase-return`                                         | B06, B07, B15, G01, G03, G05, U13 (purchase), U14 (purchase), B23, B24, B30, U25, B39, B101, U105, G100, B113, B122 |
| WP-T2 | Sales Return                                             | `modules/sales/salesReturn*`, `saleReturn*`, `txn/sale-return`                                       | B03, B04, B16, U20, U14 (return) + unblocks 3 browser cases, B22, B40, U104, B113 |
| WP-T3 | Sales + Sales Order                                      | `modules/sales/sales.ts`, `salesOrder*`, `txn/sales`, `txn/sales-order`                              | B13, B14, G06, G07, G18, U14 (order), B25, B26, B27, B29, U25, B35, B36, B38, U104, B114, G104, G105, B119, B120, B122, U118, U119, U120, U121, G107, G108, B128 |
| WP-T4 | Wh Sales                                                 | `modules/sales/wholesale*`, `txn/wholesale-sale`                                                     | B05, G11, G12, G13, U14 (Wh), B28, B29, U104, B129 |
| WP-V1 | Cash/Bank vouchers                                       | `modules/finance/cashBank*`, `PaymentForm.tsx`                                                       | B08, B09, G20, G21, U11, B38, G60, B104, B105, B106, B107, G101, G102 |
| WP-V2 | Contra, Fine Jv, Order Cancel                            | `modules/finance/contra*`, `fineJv*`, `sales/orderCancel*`, their pages                              | U10, U16, G23, G24, B29, G101 |
| WP-V3 | Approval Isu + Rtn                                       | `modules/approval*`, `ApprovalVoucherForm.tsx`, `ApprovalGrid.tsx`                                   | U06, U15, G25, G26, G27, G28, B115 |
| WP-M1 | Masters + Party Opening + Daily Rate                     | `modules/masters/*`, `finance/partyOpening.ts`, master pages, daily-rate page                        | B19, U12, U22, G31, G32, G33, G38, G39, B31, U104 |
| WP-M2 | Tag Opening / Only Tag Entry / Tag Cancel / Stock Adjust | `modules/stock/*`, their pages                                                                       | B18, U13 (tag), U17, U18, U21, G34, G35, B20, B33, B34, U29, B112, U110, G103, B123, B124 |
| WP-C1 | Company, Year Create, Balance TrFr, Books, User Create   | their modules/pages                                                                                  | B11, U19, G40–G44, B21                                           |
| WP-T5 | Hallmark Sale (D14, high priority)                       | `txn/hallmark-sale`, `modules/sales/` hallmark-only files (coordinate `sales.ts` changes with WP-T3) | B17, G15, G16, G17, B113 |
| WP-X2 | Shared lookup and help: LookupPicker blank Enter, width, MS_HELP behaviour; sidebar active state; party balance banner | `components/LookupPicker.tsx`, `lib/lookupEnter.ts`, a shared help component, sidebar/nav, the balance banner | B32, U26, U27, U28, U30, X06, U112, U113 |
| WP-X3 | **(Mac)** Business time zone: one "now" for voucher dates, VCH_TIME and ENTRY_TIME in the company's zone (Asia/Kolkata), adopted by every writer | `modules/vouchers/lifecycle.ts`, a shared clock helper, writer call sites | B37, B41 |
| WP-X1F | **(Mac)** Follow-up of merged WP-X1: resolve the transaction tax by code, not rate | `modules/shared/taxPolicy.ts`, the callers that pass the tax, Sales page tax field | B100 |
| WP-V2F | **(Mac)** Follow-up of merged WP-V2: Contra ledger legs by BOOK_INOUT, Fine Jv F1 fine totals, Contra/Fine Jv text case and keyboard flow | `modules/finance/contra*`, `fineJv*`, `vouchers/list.ts` (Fine Jv branch only), their pages | B108, B109, U107, U108 |
| WP-M1F | **(Mac)** Follow-up of merged WP-M1: Party Opening locked code + clear after save + keyboard order, Address action bar, initial focus on Party Opening and Daily Rate | `finance/partyOpening.ts`, `txn/ac-opbl`, `masters/addresses`, `txn/daily-rate` | B110, U109, U111, U104 (Party Opening, Daily Rate) |
| WP-A2F | **(Mac)** Follow-up of merged WP-A2: Enter on the shared voucher Date box advances, save refusals shown at the top, F-key strip fits | `components/VoucherChrome.tsx`, `DesktopDateInput.tsx`, the shell message area, `FormKeys.tsx` strip | B121, U100, U101 |
| WP-V1F | **(Mac)** Follow-up of merged WP-V1: bank charges slot, cheque payee cleared, focus after save, bank-mode cheque fields | `modules/finance/cashBank*`, `PaymentForm.tsx`, bank book seed | B117, B118, U116, U117, U122 |
| WP-X2F | **(Mac)** Follow-up of merged WP-X2: HelpDialog on every help (Address, Tag Print, LookupPicker F1), help on blank Enter in mandatory pickers, focus moves on in optional ones, Left/Right restores all rows | `components/LookupPicker.tsx`, `components/HelpDialog.tsx`, `lib/msHelp.ts`, `masters/addresses`, `txn/tag-print` help, call sites' `required` flags | B127, U125 |
| WP-C1F | **(Mac)** Follow-up of merged WP-C1: new-year stock and P&L start, Lock Date box focus, Year Create defaults | `modules/company/balanceTransfer*`, `reports/stockReport/sql.ts` (opening rows only), `masters/year-create`, `masters/companies` lock box | B125, B126, U123, U124 |

### Wave 2 — reports and Data Refresh (6 sessions)

| WP    | Scope                                                                                                               | Owns                                                                      | Closes                       |
| ----- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------- |
| WP-R1 | **(Mac)** Ledger Report, Stock Report, Tag Stock                                                                              | `reports/account-ledger`, `stock-report`, `tag-stock` + their API modules | U07, G50, G51, G52, G55, G56, B111, U114, U115, U128, U129 |
| WP-R2 | **(Windows)** RP_ALL family: Sales, Purchase, Approval, Order reports                                                             | `modules/reports/rpAll*`, those pages                                     | B10, G53, G54, G58, B102, B103, U106, U126, U127 |
| WP-R3 | **(Mac)** Cash Bank report (rebuild from RP_CASH_BANK) + Gst prints                                                           | new `reports/cash-book` page + API; gst docs                              | B02, G57, B128 |
| WP-D1 | **(Windows)** Data Refresh Account: enable Apply for Purchase and Sales; new families purchase-return, sales-return (recipes 1–2) | `modules/utilities/accountRefresh.ts` registry + new `*Refresh.ts`        | G45 (part), G46              |
| WP-D2 | **(Windows)** Data Refresh Account: order-cancel, sales-order, wholesale (+ rate cut, tour sales), wholesale-return (recipes 3–6) | new `*Refresh.ts` per family                                              | G45 (rest), G59 |
| WP-D3 | **(Mac)** Data Refresh Stock check (preview), Old Field classification, undo of a run                                         | `modules/utilities/stockRefresh*`, `dataRefreshOps.ts`                    | G47, G48, U103 |

Data Refresh families follow the proven recipe (Purchase #327, Sales #328); each family's desktop builders, source tables, web writer and traps are in [`lite-finish/DATA-REFRESH-RECIPES.md`](lite-finish/DATA-REFRESH-RECIPES.md): extract the writer's posting into a
pure builder both the writer and the check call → derive from stored rows → `unverified` (never a guess) for shapes
the stored rows cannot settle → fixture DB suite (UTC + Asia/Kolkata) → real-year replay with
`integration/replay-check/account-check.mjs` → Apply only per D11.

### Wave 3 — prints, restore, share (3 sessions)

| WP    | Scope                                                                                               | Closes                       |
| ----- | --------------------------------------------------------------------------------------------------- | ---------------------------- |
| WP-P1 | **(Windows)** Print content parity (D8): purchase/sales-return/order/Wh variants, master prints, Tag Print labels | G04, G08, G10, G14, G29, G30, B116, G106 |
| WP-C3 | **(Mac)** Data Backup restore; Lite Soft import against a real `.mdb` (K02)                                   | B12, G49                     |
| WP-P2 | **(Windows)** WhatsApp share button (D6)                                                                          | X03                          |

### Wave 4 — verification (Claude main agent + 3–4 sessions)

Nothing is "done" until this wave passes. See §12.

### Wave 5 — readiness for real businesses (after the build)

Cutover dry run from a sanitised .BAK (K05, WP-53), backup/restore drill, performance with a real year, security
review (WP-51 findings F-01, F-02, F-12), UAT with the owner. SaaS admin, plans and billing come after this plan.

---

## 10. Process

### 10.1 Roles

- **Claude main agent (Windows):** owns this file; launches Kiro sessions with the brief below; reviews every PR
  against the desktop source (not just CI); runs the verification wave; merges per D12; keeps §5–§8 ticked; asks
  the owner the §4 questions when they become blocking.
- **Kiro sessions:** implement one WP each, test-first, under `AGENTS.md` and the `.kiro/steering` and
  `.kiro/skills` already in the repo (datacare-test-first, datacare-verify-before-done, datacare-feature-browser-
  validation, datacare-debug, datacare-e2e-visual).
- **OpenCode:** bulk, low-risk tasks: stale catalog texts, adaptation-doc entries, message-text sweeps, test
  hardening, screenshot reviews.

### 10.2 Session brief

Ready-made, per work package: `lite-finish/<WP>.md`. The template they follow:

```
You are implementing <WP-ID> of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read AGENTS.md, then the plan's §1 (goal and adaptation rule) and your WP row in §9.
Your items: <IDs with their rows from §5-§8>.
Authority: the desktop source unified/src/csharp/DataCareNext/ (read-only). Copy its behaviour; record any
deliberate difference in docs/handbook/web/desktop-adaptations.md.
Work only in your worktree on branch agent/<wp-id>-<slug>. You own: <files>. Do not edit other WPs' files; if you
must, stop and report.
Definition of done: each item has (1) the fix, (2) a DB test for any writer change (write-set rows), (3) a browser
case in web/apps/web/test/features/modules/<module>.mjs for any screen change, run at 1366x768, (4) desktop
message texts verbatim, (5) prettier, typecheck, kernel conformance, posting-literal and size-budget gates green,
(6) the plan rows ticked. Never use --no-verify, never push to main, never force-push.
Open a PR titled "<type>(<area>): <summary> (<WP-ID>)" with "Closes: <IDs>" and the test evidence.
```

### 10.3 Verifying a PR (Claude main agent)

1. Read the desktop lines each closed item cites; check the web change does the same thing.
2. CI green: `quality`, `static-gates`, `Real-stack browser journeys`. G5 parity is red by design.
3. Run `node scripts/ci-local.mjs` on the rebased candidate while its CI runs ([`CI.md`](CI.md)). For writers: run the module's DB tests locally; for Data Refresh families also the real-year replay.
4. For screens: open the screen at 1366×768 as a **Lite** tenant (probe or by hand); check focus, Enter flow, no
   clipped controls, action bar.
5. Merge (squash). Rebase stacked branches as origin/main + own commits.

### 10.4 Merge hot spots (known conflict files)

- `web/apps/api/test/routePolicy.test.ts` route count and `routePolicy.ts` DELETE_POST_ROUTES: additive; recount.
- `web/parity/kernel-conformance-baseline.json`: shrink-only; a moved rounding site renames its entry.
- `web/apps/api/test/postingAccountLiterals.test.ts` REMAINING per file, total ≤ 32: no new literals.
- `scripts/check-size-budget.mjs`: 1,500 lines per file; split before you grow.
- `web/apps/web/test/features/baseline.json`: shrink-only.
- Browser-test gate: a production file change needs its module's browser test changed, or a
  `Browser-Test-Exempt: <reason>` line in the PR body (then push again; the gate reads the body at run time).
- Prisma: `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` must be clean;
  hand-edit relations (avoid `prisma format` reformatting unrelated models).

### 10.5 Commands (from `web/`)

```
pnpm install --frozen-lockfile
TURBO_CACHE_DIR=$PWD/.turbo/cache pnpm exec turbo run build --filter=@datacare/api...
PARITY_TEST_PORT=55441 PARITY_TEST_PROJECT=<name> node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <filters>
ALLOW_SKIP_DB_TESTS=1 pnpm --filter @datacare/api exec vitest run <files>
API_ORIGIN=http://127.0.0.1:<api> pnpm --filter @datacare/web build
env PARITY_TEST_PORT=.. PARITY_TEST_PROJECT=.. PARITY_API_PORT=<api> PARITY_WEB_PORT=<web> FEATURE_E2E_MODULES=<ids> \
  node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
env PROBE_OUT=<dir outside repo> PARITY_...=.. node scripts/parity-test-env.mjs -- node apps/web/test/features/run-visual-probe.mjs
node scripts/check-size-budget.mjs
node scripts/ci-local.mjs                     # every CI group in parallel on this machine (CI.md)
```

Each parallel session needs its own `PARITY_TEST_PORT`, `PARITY_TEST_PROJECT`, API and web ports.

---

## 11. Credit budget (Kiro)

Assumed cost per item including tests and one rework: S ≈ 40, M ≈ 150, L ≈ 400 credits.

| Wave                                    | Items                           | Estimate                     |
| --------------------------------------- | ------------------------------- | ---------------------------- |
| 0 Foundations                           | 3 WPs (one M shell, two S–M)    | 1,000                        |
| 1 Screens and writers                   | ~70 items, mostly S, ~18 M      | 6,500                        |
| 2 Reports and Data Refresh              | ~20 items incl. 4 L             | 5,000                        |
| 3 Prints, Hallmark Sale, restore, share | ~12 items                       | 2,500                        |
| 4 Verification fixes                    | what the walk finds             | 2,500                        |
| Reserve                                 | rework, conflicts, flaky reruns | 3,500                        |
| **Total**                               |                                 | **≈ 21,000** (within 20–25k) |

The main agent tracks actual credits per WP and rebalances after wave 1.

---

## 12. Test and measurement plan (wave 4, and before calling Lite done)

| Check                     | How                                                                                                                                                 | Pass criterion                                                                        |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| API + DB                  | full `vitest run` with database                                                                                                                     | 100% pass                                                                             |
| Browser, All edition      | full feature suite (CI)                                                                                                                             | 0 failing; blocked list shrinks to owner-only items                                   |
| Browser, **Lite** edition | same suite as a Lite tenant (WP-A1)                                                                                                                 | 0 failing; sidebar shows exactly the 49 menus                                         |
| Layout                    | `run-visual-probe.mjs` at 1366×768, Lite tenant                                                                                                     | 0 console/API errors, 0 clipped controls, first field focused on every voucher screen |
| Keyboard walk             | per voucher screen: Enter through every field, F1 helps, F-keys, Esc, Alt mnemonics, focus after each message — side by side with the desktop (K04) | matches the desktop or is a recorded adaptation                                       |
| Calculations              | golden vectors vs the desktop code (.NET 4.8 on Windows, WP-40/41) for sale, purchase, return, order, wholesale lines and totals                    | identical to the paisa/milligram                                                      |
| Desktop replay            | `node scripts/parity-test-env.mjs -- node apps/api/integration/replay-desktop.mjs` over the real year after every wave (SETUP-WINDOWS.md §5); compare with the 30 Nov baseline in §2 | every difference is fixed, explained by D10, or a recorded adaptation |
| Postings                  | real-year replay per Data Refresh family (`account-check.mjs`, `sales-money.mjs`)                                                                   | 0 `differs` beyond D10 key renumbering                                                |
| Prints                    | every print path renders, has the desktop report's fields and totals (D8)                                                                           | checklist per print                                                                   |
| Reports                   | each report's totals vs the desktop query on the replay tenant                                                                                      | equal                                                                                 |
| Multi-tenant              | second-tenant isolation cases (existing harness)                                                                                                    | no cross-tenant rows                                                                  |
| Performance               | a real year loaded; open each screen, run each report                                                                                               | screen < 1.5 s, report < 3 s on the Windows machine                                   |

---

## 13. Moving to the Windows machine

Native Windows (owner decision, 30 Nov), with Claude Code, Kiro and OpenCode (no Codex). Everything is in
[`SETUP-WINDOWS.md`](SETUP-WINDOWS.md): installs and versions, git settings, clone with LFS, the smoke test (wave −1),
the desktop SQL Server for real-data replays (aggregates only; password file outside the repository) and the
desktop application for side-by-side checks. The main agent's memory does not travel: [`START-HERE.md`](../START-HERE.md),
this file, `lite-finish/`, `AGENTS.md`, `CLAUDE.md` and `docs/handbook/` carry the whole context; owner decisions
are in §3.
