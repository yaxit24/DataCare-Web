import { withTxBudget } from '../shared/txBudget.js';
import type { ZoomRefine, ZoomTarget } from './voucherZoom.js';

/**
 * The voucher zoom of the Ledger Report (desktop RP_LEDR). A double click on a Ledger Detail or Voucher Summary row
 * reads the row's book from BOOK_DATA (CO_BOOK, MAIN_BOOK, MENU_NAME), refuses with "You Have No Rights..." when the
 * user's rights row for that menu says View = N, then opens the form of the book family on the row's voucher number
 * (RP_LEDR.cs DGV_VCH_DoubleClick :10624-10651, the dispatch :10667-11119; DGV_DETL_DoubleClick :11120-11594 is the same
 * table). Nothing opens when the Location box differs from the session location (:10628), which the web has no box
 * for in Lite.
 *
 * The answer is the web screen and the address that opens the voucher. A screen can open a voucher from the address
 * only if it reads `?vchNo=&coBook=` (lib/voucherZoom.ts `useVoucherZoom`, or the `zoom` option of the voucher number
 * keys, components/VoucherNumberKeys.tsx; Sales has its own effect, txn/sales/page.tsx :515-524) or, for Fine Jv,
 * `?vch=&book=` (txn/fine-jv/page.tsx:163-171). The families below are the desktop ones whose web screen does today.
 * The other RP_LEDR families (Sales Order, Wh Rtn, Karigar, Dhiran, Loan, Membership, Tour Sales, ...) answer no target
 * and the row opens nothing, until their screens read the address: each then adds one line here and its path to
 * LEDGER_ZOOM_SCREENS (plan item G110).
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
  // :10746-10773: the four TR_CASH books. Bank Received and Bank Payment are the receipt and payment screens in bank
  // mode (lib/financeBooks.ts, MDI_FORM.cs:8052-8099); each screen's right covers both of its menus (formCatalog).
  'CASH REC': { path: '/txn/receipt', query: {}, form: 'Cash / Bank/Receipt' },
  'CASH PAY': { path: '/txn/payment', query: {}, form: 'Cash / Bank/Payment' },
  'BANK REC': { path: '/txn/receipt', query: { mode: 'BANK' }, form: 'Cash / Bank/Receipt' },
  'BANK PAY': { path: '/txn/payment', query: { mode: 'BANK' }, form: 'Cash / Bank/Payment' },
  // The receipt and payment books a new web company gets (seedCompany RCT / PAY) are TR_CASH books under the MAIN_BOOK
  // names RECEIPT / PAYMENT (lib/financeBooks.ts), so their rows open the same screens.
  RECEIPT: { path: '/txn/receipt', query: {}, form: 'Cash / Bank/Receipt' },
  PAYMENT: { path: '/txn/payment', query: {}, form: 'Cash / Bank/Payment' },
  // :10781-10787
  CONTRA: { path: '/txn/contra', query: {}, form: 'Cash / Bank/Contra' },
  // :10774-10780: TR_WH_SALE opens both; the web serves the two scopes on their own pages and rights (Rate Cut is
  // Ctrl+F6, MDI_FORM.cs:16107-16121).
  'WH SALES': { path: '/txn/wholesale-sale', query: {}, form: 'Sales/Wholesale Sale' },
  'RATE CUT': { path: '/txn/rate-cut', query: {}, form: 'Cash / Bank/Rate Cut (price fixing)' },
  // :10667-10672 (TR_SALE_ORD)
  'SALES ORDER': { path: '/txn/sales-order', query: {}, form: 'Sales/Sales Order' },
  // :10809-10815 (TR_SL_ORD_ADJ)
  'ORDER CANCEL': { path: '/txn/order-cancel', query: {}, form: 'Sales/Order Cancel' },
};

/**
 * :10674-10690 and :10691-10707 (and RP_CASH_BANK.cs:3757-3773): a SALES row opens TR_SALE_HM, the Hallmark Sale form,
 * when the company's MsSalesWithHmTax (CO_SET_NEW.SALES_WITH_HMTAX) is 'Y', else TR_SALE; a PURCHASE row opens
 * TR_PURC_HM, Hallmark Purchase, when MsPurcWithHmTax (PURC_WITH_HMTAX) is 'Y', else TR_PURC.
 */
export const ledgerZoomRefine: ZoomRefine = async (prisma, scope, mainBook, target) => {
  const column =
    mainBook === 'SALES' ? 'SALES_WITH_HMTAX' : mainBook === 'PURCHASE' ? 'PURC_WITH_HMTAX' : null;
  if (!column) return target;
  const rows: Array<{ hm: string | null }> = await withTxBudget(
    prisma,
    scope.tenantId,
    'read',
    (tx: any) =>
      tx.$queryRawUnsafe(
        `SELECT "${column}" AS hm FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
        scope.tenantId,
        scope.coCode,
      ),
  );
  if (
    String(rows[0]?.hm ?? '')
      .trim()
      .toUpperCase() !== 'Y'
  )
    return target;
  return mainBook === 'SALES'
    ? { path: '/txn/hallmark-sale', query: {}, form: 'Sales/Hallmark Sale' }
    : { path: '/txn/purchase-hm', query: {}, form: 'Purchase/Hallmark Purchase' };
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
  '/txn/receipt',
  '/txn/payment',
  '/txn/contra',
  '/txn/wholesale-sale',
  '/txn/rate-cut',
  '/txn/order-cancel',
  '/txn/sales-order',
  '/txn/hallmark-sale',
];
