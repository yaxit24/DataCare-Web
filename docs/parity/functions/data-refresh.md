# Data Refresh

Desktop form `MS_UPDATE.cs` (`MDI_FORM.cs:7378-7385`), menu Company; web screen `/utilities/data-refresh`, routes
`/utilities/data-refresh`. The desktop deletes the ledger or the stock of the location and builds it again from the vouchers.
The web compares first and repairs only what differs; the owner chose this (desktop-adaptations.md "Data Refresh"). Refresh Stock
is the Stock button here, not a menu of its own.

## Screen

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DRF-001 | Six buttons: Approval Adj, Account, Stock, Field Update, Image Data, Old Field | MS_UPDATE.cs:1260-1620; MS_UPDATE.cs:2027-2186 | `apps/web/app/(app)/utilities/data-refresh/page.tsx:9-51`; `apps/web/app/(app)/utilities/data-refresh/page.tsx:354-390` | SAME | apps/web/test/features/modules/dataRefresh.mjs (entry.six-visible-actions, layout.desktop-arrangement-exit-and-escape) | - |
| DRF-002 | "You Have No Print Rights....." on Account and Stock | MS_UPDATE.cs:2338-2342; MS_UPDATE.cs:2661-2665 | `apps/api/src/routes/dataRefreshContract.ts:1-156` | SAME | apps/web/test/features/modules/dataRefresh.mjs (rights.caption-print-handoff) | - |
| DRF-003 | Approval Adj, Field Update, Image Data and Old Field without the Print right | MS_UPDATE.cs:8242-8248; MS_UPDATE.cs:3933-3940; MS_UPDATE.cs:8273-8290; MS_UPDATE.cs:8860-8870 | `apps/api/src/routes/dataRefreshContract.ts:1-156` | WEB-CHANGE | - | Owner decision G225, docs/handbook/web/data-refresh.md: the desktop runs them for everybody, the web asks the Print right for all six. |
| DRF-004 | One press runs the work at once | MS_UPDATE.cs:2343-2353; MS_UPDATE.cs:2666-2802; MS_UPDATE.cs:8245-8268 | `apps/web/app/(app)/utilities/data-refresh/page.tsx:235-280` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh": first a preview, then Apply, both in the History list. |
| DRF-005 | Undo of a run | MS_UPDATE.cs:2334-2399 | `apps/api/src/modules/utilities/dataRefreshUndo.ts:1-352`; `apps/web/app/(app)/utilities/data-refresh/page.tsx:283-306` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh": web addition, apps/web/test/features/modules/dataRefresh.mjs (history.undo-account-repair). |
| DRF-006 | Esc and Exit | MS_UPDATE.cs:2250-2253; MS_UPDATE.cs:2303-2306 | `apps/web/app/(app)/utilities/data-refresh/page.tsx:315-330` | SAME | apps/web/test/features/modules/dataRefresh.mjs (layout.u291-menu-open-focus-esc-exit-in-window) | - |
| DRF-007 | Save, Print, Delete do nothing; Cancel clears | MS_UPDATE.cs:2309-2332 | `apps/web/app/(app)/utilities/data-refresh/page.tsx:344-380` | DIFFERENT | - | Desktop shows Save, Print and Delete, which do nothing (`MS_UPDATE.cs:2309-2332`). Web leaves them out. ([audit](../web-change-audit.md), class D.) Recorded until then as: desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": no buttons that do nothing. |

## Account

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DRF-008 | Contra, Fine Jv, Cash, Bank, Purchase, Sales: ledger, day book and GST rows built again from the voucher | MS_UPDATE.cs:2458-2486 | `apps/api/src/modules/utilities/accountRefresh.ts:178-187`; `apps/api/src/modules/utilities/accountRefresh.ts:682-743` | SAME | apps/web/test/features/modules/dataRefresh.mjs (account.contra-check-and-repair, account.cash-bank-check-and-repair, account.purchase-check-and-repair, account.sales-check-and-repair); apps/api/test/accountRefresh.db.test.ts | Money and tax. Only vouchers that differ are written. |
| DRF-009 | Purchase Return, Sales Return, Sales Order, Order Cancel, Wh Sales, Wh Sales Return | MS_UPDATE.cs:2454-2456; MS_UPDATE.cs:2478-2482; MS_UPDATE.cs:2498-2500; MS_UPDATE.cs:2530-2534; MS_UPDATE.cs:2570-2574; MS_UPDATE.cs:2624-2626 | `apps/api/src/modules/utilities/accountRefresh.ts:166-200` | DIFFERENT | apps/web/test/features/modules/dataRefresh.mjs (account.sales-order-check-and-repair); apps/api/test/support/accountRefreshWholesaleSuite.ts; apps/api/test/support/accountRefreshPurchaseReturnSuite.ts; apps/api/test/support/accountRefreshSalesReturnSuite.ts; apps/api/test/support/accountRefreshOrderCancelSuite.ts | Money and tax: Sales Order and Wh Sales are repaired. Purchase Return, Sales Return, Order Cancel and Wh Sales Return still list only: their repairs are proved on fixtures, but owner decision D11 asks for a real year too, and the two real years hold no such voucher that could show it. |
| DRF-010 | Party openings | MS_UPDATE.cs:2452 | `apps/api/src/modules/finance/partyOpeningRefresh.ts:1-334` | SAME | apps/web/test/features/modules/dataRefreshAccount.mjs (account.party-opening-check-and-repair); apps/api/test/support/accountRefreshPartyOpeningSuite.ts | Money and metal. |
| DRF-011 | Interstate, discounted and book 099/199 Sales Returns | MS_UPDATE.cs:2534 | `apps/api/src/modules/utilities/accountRefresh.ts:682-743` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh: Sales Return GST register on books 099/199 and interstate returns": shown as unverified. Tax. |
| DRF-012 | Books without a data type become A | MS_UPDATE.cs:2347-2348 | `apps/api/src/modules/utilities/accountFollowUps.ts:30-130` | SAME | apps/web/test/features/modules/dataRefreshAccount.mjs (account.remarks-and-book-types); apps/api/test/accountRefreshCashBank.db.test.ts | Button Book Types, for the session's company. |
| DRF-013 | Cash and bank vouchers without a clearing date get the voucher date | MS_UPDATE.cs:2349 | `apps/api/src/modules/utilities/oldFieldClearing.ts:26-88` | SAME | apps/api/test/oldFieldClearing.db.test.ts | Money. Button Clearing Dates, for the session's company, location and year. |
| DRF-014 | Bank clearing dates survive the rebuild | MS_UPDATE.cs:2350-2352; MS_UPDATE.cs:2380-2396 | `apps/api/src/modules/utilities/accountRefresh.ts:682-743` | SAME | apps/api/test/accountRefreshCashBank.db.test.ts; apps/api/test/accountRefreshSales.db.test.ts | Money: bank reconciliation. |
| DRF-015 | Order adjustments dated before the year are deleted | MS_UPDATE.cs:2414 | `apps/api/src/modules/utilities/accountRefresh.ts:178-187` | NOT-PROVEN | - | No case. On the desktop these rows come from the restored old year; the web has one database. |
| DRF-016 | Voucher remarks of every book written again | MS_UPDATE.cs:2354-2379 | `apps/api/src/modules/utilities/accountFollowUps.ts:132-324` | SAME | apps/web/test/features/modules/dataRefreshAccount.mjs (account.remarks-and-book-types); apps/api/test/accountRefreshCashBank.db.test.ts | Button Remarks. A remark that no voucher has stays; the desktop drops it (desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)"). |
| DRF-017 | Ledger rows without a voucher | MS_UPDATE.cs:2409-2412 | `apps/api/src/modules/utilities/accountRefresh.ts:682-743` | WEB-CHANGE | - | docs/handbook/web/data-refresh.md (owner decision 2026-11-27): the desktop deletes them, the web lists them as orphan. Money: they stay in the balance until support removes them. |
| DRF-018 | Vouchers in a locked period | MS_UPDATE.cs:2409 | `apps/api/src/modules/utilities/accountRefresh.ts:682-743` | WEB-CHANGE | - | docs/handbook/web/data-refresh.md (owner decision 2026-11-27): the desktop rebuilds them too, the web leaves them and says locked. |
| DRF-019 | "Account Refersh Process Complete." | MS_UPDATE.cs:2397 | `apps/api/src/modules/utilities/accountRefresh.ts:708`; `apps/web/app/(app)/utilities/data-refresh/page.tsx:266-271` | SAME | apps/web/test/features/modules/dataRefresh.mjs (output.message-and-history) | - |

## Stock

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DRF-020 | All Lite voucher types compared with their stock, stone and lot rows | MS_UPDATE.cs:2831-3040 | `apps/api/src/modules/utilities/stockRefreshOperation.ts:1-131`; `apps/api/src/modules/utilities/stockRefreshCoverage.ts:1-352` | SAME | apps/web/test/features/modules/dataRefresh.mjs (stock.check-by-area); apps/api/test/stockRefreshLite.db.test.ts; apps/api/test/stockRefreshCoverage.test.ts | Stock: check only. |
| DRF-021 | Wrong or missing stock rows of Wh Sales, Purchase and Sales Order built again | MS_UPDATE.cs:2845-2850; MS_UPDATE.cs:2879-3040 | `apps/api/src/modules/utilities/stockRefreshApply.ts:59-76`; `apps/api/src/modules/utilities/stockRefreshApply.ts:360-420` | SAME | apps/web/test/features/modules/dataRefresh.mjs (stock.repair-by-area-verified); apps/api/test/stockRefreshApply.db.test.ts; WIN2-VERIFY-2 (R1) | Stock and metal. Per area, only vouchers that differ. |
| DRF-022 | Wrong or missing stock rows of Sales, Sales Return, Purchase Return, Order Cancel, Approval, Tag Opening, Item Opening, Tag Cancel | MS_UPDATE.cs:2845-2850; MS_UPDATE.cs:2879-3040 | `apps/api/src/modules/utilities/stockRefreshApply.ts:59-76`; `apps/api/src/modules/utilities/stockRefreshApply.ts:360-420` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh: Stock repair" and owner decision D11: shown, no Apply yet, so the stock stays wrong until the voucher is saved again. Stock and metal. |
| DRF-023 | Stock rows without a voucher | MS_UPDATE.cs:2845 | `apps/api/src/modules/utilities/stockRefreshApply.ts:1-60` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh: Stock repair": the desktop deletes them, the web lists them. Stock. |
| DRF-024 | Corrections before the build: fine of tags, tag serials, blank marks, product and type from the item | MS_UPDATE.cs:2667-2793 | `apps/api/src/modules/utilities/stockRefreshCorrections.ts:1-412` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh: Stock corrections": made in memory, written only for a voucher that is repaired. Metal: a tag with fine 0 keeps it. |
| DRF-025 | Corrections after the build: size, design, counter 001 | MS_UPDATE.cs:2808-2809; MS_UPDATE.cs:2875 | `apps/api/src/modules/utilities/stockRefreshCorrections.ts:1-412` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh: Stock corrections". |
| DRF-026 | Openings carried from last year | MS_UPDATE.cs:2831-3040; Ac_Stock.cs:11-18 | `apps/api/src/modules/utilities/stockRefreshCoverage.ts:1-352` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh: carried openings in the Stock check". Stock. |
| DRF-027 | Date boxes on a double-click on the form, used when posting by day is on | MS_UPDATE.cs:32144-32149; MS_UPDATE.cs:2833-2843 | `apps/api/src/modules/utilities/stockRefreshOperation.ts:1-131` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": the boxes have no effect at the installer setting. |
| DRF-028 | "Stock Refresh Process Complete." | MS_UPDATE.cs:2827 | `apps/api/src/modules/utilities/stockRefreshApply.ts:360-420` | NOT-PROVEN | - | The text of an applied area is not checked by a case. |

## Approval Adj

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DRF-029 | Issue lines marked returned when a return, sale, wh sale or rate cut names them | MS_UPDATE.cs:8248-8261 | `apps/api/src/modules/utilities/dataRefreshOps.ts:85-203` | SAME | apps/web/test/features/modules/dataRefresh.mjs (formula.approval-four-consumed-sources); apps/api/test/dataRefreshApproval.db.test.ts | Stock: decides what is still out. |
| DRF-030 | Tags marked out only when an open issue line holds them | MS_UPDATE.cs:8265-8267 | `apps/api/src/modules/utilities/dataRefreshOps.ts:85-203` | SAME | apps/web/test/features/modules/dataRefresh.mjs (create.approval-single-transaction, scope.location-sentinel) | Stock. |
| DRF-031 | "Approval Refersh Process Complete." | MS_UPDATE.cs:8268 | `apps/api/src/modules/utilities/dataRefreshOps.ts:137-248` | SAME | apps/web/test/features/modules/dataRefresh.mjs (output.message-and-history) | - |

## Field Update, Image Data, Old Field

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DRF-032 | Main group of the accounts follows the account group; empty defaulter mark becomes N | MS_UPDATE.cs:3933-8206 | `apps/api/src/modules/utilities/dataRefreshFieldUpdate.ts:1-103` | SAME | apps/api/test/dataRefreshFieldUpdate.db.test.ts; apps/web/test/features/modules/dataRefresh.mjs (history.undo-field-update) | Money: the main group decides what Balance TrFr carries. |
| DRF-033 | The other Field Update steps change the database itself | MS_UPDATE.cs:3933-8206 | `apps/api/src/modules/utilities/dataRefreshFieldUpdate.ts:1-23` | WEB-CHANGE | - | orchestration/work/WP-24/field-update.md; desktop-adaptations.md "Data Refresh": the web's releases do this. |
| DRF-034 | Image Data makes the tag image database | MS_UPDATE.cs:8273-8483 | `apps/api/src/modules/utilities/dataRefreshOps.ts:253-279` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh"; apps/web/test/features/modules/dataRefresh.mjs (journey.image-semantic-migration): the web has the table already. |
| DRF-035 | Old Field: 1,768 upgrade steps, then the program ends | MS_UPDATE.cs:8860-31779 | `apps/api/src/modules/utilities/oldFieldOperation.ts:1-230` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh: Old Field": shown for review, never run; clearing dates can be filled by their own button. |

## Support tools on Ctrl+O

The desktop shows eleven more buttons on Ctrl+O in every edition. The Data Refresh page of the web has none; the administrator's
page `/utilities/data-repair` has nine of them as separate repairs, but it is not in the Lite menu.

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DRF-036 | Opening balances taken from the ledger | MS_UPDATE.cs:32108-32142 | `apps/api/src/modules/utilities/dataRepairOps.ts:349-554` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": the support tools behind Ctrl+O are on the administrators' Data Repair page. |
| DRF-037 | Fine of karigar on tags, sales and wh sales lines | MS_UPDATE.cs:32009-32043 | `apps/api/src/modules/utilities/dataRepairOps.ts:68-135` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": the support tools behind Ctrl+O are on the administrators' Data Repair page. |
| DRF-038 | Sales tag weight taken from the tag | MS_UPDATE.cs:31985-32007 | `apps/api/src/modules/utilities/dataRepairOps.ts:201-348` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": the support tools behind Ctrl+O are on the administrators' Data Repair page. |
| DRF-039 | Sales lines whose tag serial is 0 | MS_UPDATE.cs:31781-31869 | `apps/api/src/modules/utilities/dataRepairOps.ts:1217-1300` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": the support tools behind Ctrl+O are on the administrators' Data Repair page. |
| DRF-040 | Sales tags that are not in tag stock lose their tag number | MS_UPDATE.cs:32457-32487 | `apps/api/src/modules/utilities/dataRepairOps.ts:555-664` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": the support tools behind Ctrl+O are on the administrators' Data Repair page. |
| DRF-041 | Tags that are twice in stock and cancelled | MS_UPDATE.cs:8692-8858 | `apps/api/src/modules/utilities/dataRepairOps.ts:924-1038` | DIFFERENT | - | Stock: Data Repair page only; the renumbering of Wh Sales and retail sales tag serials in the same button (`:8735-8856`) is not in it. |
| DRF-042 | Serial numbers of all books (SrNo Mast) | MS_UPDATE.cs:31913-31942 | `apps/api/src/modules/utilities/srnoMastRepair.ts:55-90` | DIFFERENT | - | Desktop's button only adds the serial records that are missing and changes nothing else (`MS_UPDATE.cs:31913-31942`), so nothing can be lost. Web has it on another page, Data Repair, for administrators. ([audit](../web-change-audit.md), class D.) Recorded until then as: desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": the support tools behind Ctrl+O are on the administrators' Data Repair page. |
| DRF-043 | Stone line serials of tags | MS_UPDATE.cs:31944-31983 | `apps/api/src/modules/utilities/dataRepairOps.ts:797-923` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": the support tools behind Ctrl+O are on the administrators' Data Repair page. |
| DRF-044 | Stock Type A for all | MS_UPDATE.cs:32489-32518 | `apps/api/src/modules/utilities/dataRepairOps.ts:136-200` | DIFFERENT | - | Desktop's button only sets type A on tags that are in stock (`MS_UPDATE.cs:32489-32518`); in Lite they have it already, so nothing can be lost. Web has it on another page, Data Repair, for administrators. ([audit](../web-change-audit.md), class D.) Recorded until then as: desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": the support tools behind Ctrl+O are on the administrators' Data Repair page. |
| DRF-045 | Delete all tag stock and loose openings, tagged sales become loose | MS_UPDATE.cs:31871-31911 | `apps/api/src/modules/utilities/dataRepairOps.ts:1-60` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": stock: a button that deletes every tag with no undo is not copied. |
| DRF-046 | Crm Data | MS_UPDATE.cs:8505-8690 | `apps/api/src/modules/utilities/dataRepairOps.ts:1-60` | WEB-CHANGE | - | desktop-adaptations.md "Data Refresh and Balance TrFr (WP-FX11)": the CRM pack is not part of Lite. |

Not reachable in Lite: 4 branches, Mfg (needs the setting M), Scheme Data (AppScheme), the data type copies of editions A and E
(`:2709-2723`, `:2803-2807`) and the fixes for single licences.
