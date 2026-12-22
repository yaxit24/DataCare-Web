/**
 * The Sales Invoice's form routes (TR_SALE), kept out of routePolicy.ts, which is at its size cap. routePolicy registers
 * them with its own `route()` and checks.
 */
export const SALES_INVOICE_ROUTES: readonly string[] = [
  'POST /sales',
  'GET /sales/:vchNo',
  'GET /sales/:vchNo/print',
  'PUT /sales/:vchNo',
  'GET /sales/print-files', // WP-26 (D6): the sale book's PRINT_MAST file list and its "Set" default
  'POST /sales/print-files/default',
  'DELETE /sales/:vchNo',
  'GET /sales/invoice',
  // TR_SALE.cs:20562 Apr No help, :20008 its import, and both saved in one createSale transaction.
  ...['GET /sales/approval-help', 'GET /sales/approval-import'],
  'POST /tour/:vchNo/bill',
  'GET /sales/urd-books', // Owner decision 2B: a T book's Old Gold / Silver URD book (TR_SALE.cs:18756-18842)
  'GET /sales/taxes', // B100: the bill tax help and a new bill's code (TR_SALE.cs:18668, :14168-14184)
  'GET /sales/settlement-accounts', // B17 TR_SALE_HM.cs:13306; form=sale: Sales U210 (TR_SALE.cs:18626-18634)
  // WP-T3: the tag scan (TR_SALE.cs:12487-12640), Lbr% minimum (:13113-13130), Ord No help (:7293-7356) and the
  // EMP_AS_USER employee of a new bill (G108, :14110-14114).
  ...['GET /sales/tag-scan', 'GET /sales/min-labour', 'GET /sales/pending-orders'],
  // The cells a chosen item fills (TR_SALE.cs:12700-12790) and the credit-note help (:6529-6559).
  ...['GET /sales/entry-helps', 'GET /sales/item-pick', 'GET /sales/credit-notes'],
  // WP-FX14 (routes/saleHelps.ts): loose pieces (TR_SALE.cs:12234), order tags and rates (:11891, :12069), the item's
  // stock (:13043), the bill lists of Voucher No (:16534, :16874), the opening balance (:14274) and the PAN box (:20367).
  ...['GET /sales/loose-pieces', 'GET /sales/order-tags', 'GET /sales/order-rates'],
  ...[
    'GET /sales/item-stock',
    'GET /sales/row-image',
    'GET /sales/bills',
    'GET /sales/opening-balance',
  ],
  'POST /sales/party-pan',
];
