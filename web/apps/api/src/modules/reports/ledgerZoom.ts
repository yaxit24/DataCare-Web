import type { ZoomTarget } from './voucherZoom.js';

/**
 * The voucher zoom of the Ledger Report (desktop RP_LEDR). A double click on a Ledger Detail or Voucher Summary row
 * reads the row's book from BOOK_DATA (CO_BOOK, MAIN_BOOK, MENU_NAME), refuses with "You Have No Rights..." when the
 * user's rights row for that menu says View = N, then opens the form of the book family on the row's voucher number
 * (RP_LEDR.cs DGV_VCH_DoubleClick :10624-10651, the dispatch :10667-11119; DGV_DETL_DoubleClick :11120-11594 is the same
 * table). Nothing opens when the Location box differs from the session location (:10628), which the web has no box
 * for in Lite.
 *
 * The answer is the web screen and the address that opens the voucher. A screen can open a voucher from the address
 * only if it reads `?vchNo=&coBook=` (lib/voucherZoom.ts `useVoucherZoom`; Sales has its own effect, txn/sales/page.tsx
 * :515-524) or, for Fine Jv, `?vch=&book=` (txn/fine-jv/page.tsx:163-171). The families below are the desktop ones whose
 * web screen does today. The other RP_LEDR families (Cash/Bank, Contra, Wh Sales, Sales Order, Karigar, Dhiran, Loan,
 * Membership, ...) answer no target and the row opens nothing, until their screens read the address: each then adds one
 * line here and its path to LEDGER_ZOOM_SCREENS (plan item G110).
 */
export const LEDGER_ZOOM_TARGETS: Readonly<Record<string, ZoomTarget>> = {
  // :10674-10690 (TR_SALE; TR_SALE_HM is Hallmark Sale, which has no zoom address yet)
  SALES: { path: '/txn/sales', query: {}, form: 'Sales/Sales Invoice' },
  // :10865-10881
  'SALES RETURNE': { path: '/txn/sale-return', query: {}, form: 'Sales/Sales Return' },
  // :10691-10707
  PURCHASE: { path: '/txn/purchase', query: {}, form: 'Purchase/Purchase Invoice' },
  // :10708-10724 (TR_KR_ISU is Purchase Rtn)
  'PURC RETURN': { path: '/txn/purchase-return', query: {}, form: 'Purchase/Purchase Return' },
  // :11022-11027 (TR_PURC_HM is Hallmark Purchase)
  'TAG PURCHASE': { path: '/txn/purchase-hm', query: {}, form: 'Purchase/Hallmark Purchase' },
  // :10788-10794 (TR_CONTRA in its Fine Jv mode)
  'FINE JV': {
    path: '/txn/fine-jv',
    query: {},
    form: 'Cash / Bank/Fine JV (metal transfer)',
  },
  // :10931-10936 (TR_TAG_CAN in its transfer mode)
  'TAG TRFR': { path: '/txn/tag-transfer', query: {}, form: 'Inventory/Tag Transfer' },
};

/** The web screens that read a zoom address; a target outside this list would open an empty form. */
export const LEDGER_ZOOM_SCREENS: readonly string[] = [
  '/txn/sales',
  '/txn/sale-return',
  '/txn/purchase',
  '/txn/purchase-return',
  '/txn/purchase-hm',
  '/txn/fine-jv',
  '/txn/tag-transfer',
];
