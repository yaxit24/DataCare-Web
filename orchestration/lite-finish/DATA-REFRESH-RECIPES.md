# Data Refresh: recipe per voucher family

Data Refresh → Account in the web is a per-family **check and repair** (registry:
`web/apps/api/src/modules/utilities/accountRefresh.ts`). Done: contra, fine-jv, cash-bank (Apply on), purchase and
sales (check only; replay clean — WP-D1 turns Apply on). Researched 30 November 2026 from the desktop source
(`unified/src/csharp/DataCareNext/`: `Ac_Ledr.cs`, `Ac_Rojmel.cs`, `Ac_Tax.cs`, `Ac_Stock.cs`, `MS_UPDATE.cs`).
Web paths are under `web/apps/api/src/modules/`.

## The recipe (Purchase #327 and Sales #328 are the worked examples)

1. **One builder.** Extract the web writer's posting into a pure function that both the writer and the check call
   (`purchasePosting.ts` `purchasePostInput`, `salePosting.ts` `salePostInput`). The writer's output must not change:
   run the module's full DB tests before and after.
2. **Derive from stored rows.** `<family>Refresh.ts` reads the stored source rows (header, details, tenders) as
   the desktop builder does, resolves accounts from the book slots, and returns the expected AC_DATA / ROJ_MEL_DATA /
   TAX_DATA.
3. **Never guess.** Return `unverifiedReason` for anything the stored rows cannot settle: request-typed accounts
   without a stored leg to confirm them, configuration drift, older shapes. Unverified vouchers are never repaired.
4. **Register** the family in `accountRefresh.ts` (`mainBook`, `bookFilter`, `headerTable`, `versionTables`,
   `desktopSource`, `derive`, `lock`), not in `ACCOUNT_REFRESH_VERIFIED`.
5. **Tests.** A fixture DB suite in UTC and Asia/Kolkata (`test/support/accountRefresh<Family>Suite.ts`): every
   writer shape checks clean; damaged tables report `differs`; drift reports `unverified`; Apply is refused. A
   browser case in `web/apps/web/test/features/modules/dataRefresh.mjs`.
6. **Real year.** Run `web/apps/api/integration/replay-check/account-check.mjs <family>` over the owner's year
   (SETUP-WINDOWS.md §5; aggregates only). Fix every real difference in the builder (and so in the writer).
7. **Apply** only when the replay shows no `differs` (D11): add the family to `ACCOUNT_REFRESH_VERIFIED` with the
   replay numbers in its comment and in `docs/handbook/web/data-refresh.md`.

**Rules that hold for every desktop builder:** each leg copies `HD_VCH_NO` and `MAIN_USER` from the header; the key
is `CO+LC+YEAR+BOOK+VCH_NO[+STR(SR_NO)]+'nn'`; books join by `CO_BOOK` only (no `CUR_USE` filter — retired books are
rebuilt; use `resolveBookPolicyTx(..., { includeRetired: true })`); the desktop wipes TAX_DATA for the whole company
before a refresh and rebuilds it only where a GST builder exists — **the web must not copy that wipe**. The 2024-25
data was written by an older build with other leg numbers (D10): compare money ignoring keys
(`integration/replay-check/sales-money.mjs` shows how) before concluding a builder is wrong.

## Lite families, in order

| # | Family | Desktop builders (Ledr / Rojmel / Tax; MS_UPDATE call) | Source and books | Web writer | Builder today | Traps | Size |
|---|---|---|---|---|---|---|---|
| 1 | purchase-return | `Purc_Rtn_Ledr` Ac_Ledr 481-564 / `Purc_Rtn_Rojmel` Ac_Rojmel 763-796 / `Purc_Rtn_GST` Ac_Tax 229-250 (2572-2576) | PR_DATA + PR_DETL; `MAIN_BOOK='PURC RETURN'`, `BOOK_INOUT='O'`; splits on `ITM_TYPE='A'` | `purchase/purchaseReturn.ts` `writePurchaseReturnTx` | Pure: `buildPurchaseReturnLedger` (:101), `buildExpenseLegs` (purchasePosting.ts:125), `buildPurchaseReturnRojmel` (shared/rojmel.ts:1510); totals and tax rows inline (:568) | Desktop literal `00095`; PR_IDTL/DM_DATA are not posting tables; reuse purchase's role classifier | S–M |
| 2 | sales-return | `SaleReturn_Ledr` 1321-1396 / `SaleReturn_RojMel` 584-616 / `Sales_Rtn_GST` 179-204 (2532-2536) | SL_DATA + SL_DETL_RTN (+ SL_DETL); `MAIN_BOOK='SALES RETURNE'`, `BOOK_INOUT='I'` | `sales/salesReturn.ts` `createSaleReturn` | `buildReturnLedger` (:109), `buildIncomeLegs`, `buildSaleRojmel` pure; totals and tax rows (:592) inline — extract `saleReturnPostInput` | Header shares SL_DATA with sales; SL_DETL_RTN rows on SALES vouchers belong to sales (`savedSaleReturn.ts`); separate `RATE_UNFIX='Y'` branch; desktop literals `00041`/`00095` vs web book slots (unverified when a slot is missing). Depends on WP-T2 (RTN_* columns, B04) | M |
| 3 | order-cancel | `Order_Adj_Ledr` 928-939 / `Order_Adj_Rojmel` 392-403 (2498-2500) | SL_ORD_ADJ; `MAIN_BOOK='ORDER CANCEL'`; keys `STR(SR_NO)+'01'..'04'` | `sales/orderCancel.ts` `postOrderCancel` → `writeOrderCancelTx` | Done (WP-D2): `orderCancelPostings` exported, `orderCancelRefresh.ts`, preview only | Desktop kasar account literal `00042` vs web cancel-book slot 2 (kasar account not stored: unverified when unset/different); `PAID_AC` request-typed but stored; do not copy `DELETE SL_ORD_ADJ WHERE VCH_DATE<opening` or `Ord_in_Ord` | S |
| 4 | sales-order | `Order_Ledr` 28-60 / `Order_Rojmel` 9-28; no GST (2454-2456) | SL_ORD_DATA + UPI_DATA; Ledr `('SALES ORDER','TOUR ORDER')`, Rojmel `('SALES ORDER')` only | `sales/salesOrder.ts` → `salesOrderPostingRows.ts` `orderPostingRowsTx` | Done (WP-D2): `salesOrderRefresh.ts` feeds stored rows to `orderPostingRowsTx`, preview only | Legs 01-06 only when BOOK_DETL `SR_NO=1`; rate-cut leg is one-sided **by owner decision D16** (copy the desktop); legacy order rows (salesOrder.ts:1189); check the web writes no day book for TOUR ORDER | S–M |
| 5 | wholesale (+ rate cut, tour sales) | `Wh_Sales_Ledr` 613-779 / `Wh_Sales_Rojmel` 221-311 / `Bul_Sales_GST` 251-266 (2478-2482) | RATE_CUT_DATA; `MAIN_BOOK IN ('WH SALES','RATE CUT','BUL WH SALE','TOUR SALES')` | `sales/rateCut.ts` `writeRateCut` / `postWholesaleSale`; day book in `wholesaleResiduals.ts` `rateCutRojmelRows` | Done (WP-D2): `wholesaleRefresh.ts` builds the figures from stored RATE_CUT_DATA, preview only | Desktop GST only for `BUL WH SALE`: compare TAX_DATA only there, unverified elsewhere; quotation mode (:2258) does not post; ~60 slot-driven legs. Depends on WP-T4 | L |
| 6 | wholesale-return | `Wh_Sales_Rtn_Ledr` 780-839 / `Wh_Sales_Rtn_Rojmel` 312-335; no GST (2626-2628) | RATE_CUT_DATA; `MAIN_BOOK IN ('WH RTN')` | `sales/wholesaleSaleReturn.ts` `saveWholesaleSaleReturn` | Done (WP-D2): `wholesaleReturnRefresh.ts` derives from Ac_Ledr.cs:780-839 / Ac_Rojmel.cs:312-335 (the writer differs, B44), preview only | Writer lists TAX_DATA in its write set but the desktop never rebuilds it for WH RTN; shares RATE_CUT_DATA with family 5 (filter by book) | M |
| — | approval issue/return, tag opening, tag cancel, stock adjust | none (no Ac_Ledr/Rojmel/Tax builder) | — | post no ledger | — | Stock refresh only | — |

## Not Lite (after the Lite families, if wanted)

labour (`LbrWork`, M), tag-split (S, builders already pure in `stock/tagSplitRows.ts`), other-purchase (M),
scheme / scheme-adjust (M–L), old-sale (M), fine-cut (M). Two need an owner decision first: **stock in/out** (the
desktop posts it only for registration `HM396NEHM`; the web always posts) and **tag-weight change** (the desktop
replaces the whole tag, the web posts only the delta).

## Stock refresh (WP-D3: check first, Apply later)

The desktop deletes MAIN_STOCK, LOT_DETL, DM_DATA and DM_KR_DATA, then rebuilds from every voucher family. Lite
builders and the web writers that own those rows:

| Area | Desktop builders | Web writers |
|---|---|---|
| Sales | `Sale_Stk`, `Dm_Sale_Detl`, `Dm_Sale_Lbr_Detl`, `Dm_Sale_eInv_Detl` | `sales/sales.ts`, `saleStockRows.ts` |
| Sales Return | `SaleReturn_Stk`, `Dm_Sale_Return_Detl` | `salesReturn.ts`, `savedSaleReturn.ts`, `saleReturnNumericUpdate.ts` |
| Wholesale | `Wh_Sale_Stk`, `Dm_Wh_Tour_Sale_Detl`, `Dm_Vp_Sale_Sale_Detl` | `rateCut.ts`, `rateCutTags.ts`, `vpParcel.ts` |
| Wholesale Return | `Wh_Sale_Rtn_Stk`, `Dm_Wh_Rtn_Sale_Detl` | `wholesaleSaleReturn.ts` |
| Sales Order | `Order_Stk` | `salesOrderStock.ts`, `salesOrderTags.ts` |
| Order Cancel | `Ord_Adj_Stk` | `orderCancelTags.ts` |
| Purchase | `Purc_Stk`, `Dm_Purc_Detl`, `PrKr_Lot` | `purchase/purchase.ts` |
| Purchase Return | `Purc_Rtn_Stk`, `Dm_PrRtn_Detl` | `purchaseReturn.ts` |
| Approval | `Apr_Isu_Stk`, `Apr_Rtn_Stk`, `Dm_Apr_Trfr_Detl` | `tour/approvalVoucher.ts`, `approvalRows.ts`, `sales/approvalSaleReferences.ts` |
| Tag Opening | `Tag_Opbl_Stk`, `Dm_Tag_Detl`, `TagGen_Lot` | `stock/stock.ts` `createTagTx`, `tagOpeningLifecycle.ts` |
| Tag Cancel / Stock Adjust | `Tag_Can_Stk`, `Dm_Tag_Cancel_Detl`, `StkAdj_Lot` | `stock/tagCancel.ts`, `tagCancelRows.ts`, `stockAdjustLots.ts` |
| Item opening | `Itm_Opbl_Stk`, `Item_Lot_Stk`, `Dm_Itm_Opbl_Detl` | `stock/itemOpening.ts` |

The web's Stock refresh (`utilities/dataRefreshOps.ts` `data-refresh-stock`) is blocked today; WP-D3 builds the
check per area with the same "never guess" rule.
