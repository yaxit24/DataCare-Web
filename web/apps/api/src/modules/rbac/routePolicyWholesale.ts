/**
 * The Wh Sales family's form routes (TR_WH_SALE on WH SALES / WH QUOT books and the wholesale return), kept out of
 * routePolicy.ts, which is at its size cap. routePolicy registers them with its own `route()` and checks.
 */
// "Wh Sales" opens TR_WH_SALE on 'WH SALES' (MDI_FORM.cs:8038-8046) and "Rate Cut" on 'RATE CUT' (:8110-8118), each own right.
export const WHOLESALE_FORM_ROUTES: ReadonlyArray<readonly [string, readonly string[]]> = [
  [
    'Sales/Wholesale Sale',
    [
      'POST /wholesale-sales',
      'GET /wholesale-sales/:vchNo',
      'GET /wholesale-sales/:vchNo/print',
      'PUT /wholesale-sales/:vchNo',
      'DELETE /wholesale-sales/:vchNo',
      // WP-T4: TR_WH_SALE.cs:10295 order-reserved tags, :16224/:16576 the approval import, :17440 the quotation
      // import, :10345-10382 the F1 touch master.
      'GET /wholesale-sales/help/order-tags',
      'GET /wholesale-sales/help/approvals',
      'GET /wholesale-sales/approval-import',
      'GET /wholesale-sales/help/quotations',
      'GET /wholesale-sales/quotation-import',
      'POST /wholesale-sales/touch',
      // WP-P1 (G14): PrintVchSet's file list (TR_WH_SALE.cs:11929-11990) and BtnTagSet_Click's Set (:17401-17410).
      'GET /wholesale-sales/print-files',
      'POST /wholesale-sales/print-files', // a new print name (:17308-17332)
      'POST /wholesale-sales/print-files/default',
      // WP-T4G (B219): the Employee a new voucher opens with (:12013-12020, :12146-12150).
      'GET /wholesale-sales/entry-helps',
    ],
  ],
  [
    'Sales/Wholesale Quotation',
    [
      'POST /wholesale-quotations',
      'GET /wholesale-quotations/:vchNo',
      'GET /wholesale-quotations/:vchNo/print',
      'PUT /wholesale-quotations/:vchNo',
      'DELETE /wholesale-quotations/:vchNo',
      // WP-W1: Wh Quotation opens TR_WH_SALE (MDI_FORM.cs:8238-8246), so CLEAR_DATA's employee (:12013-12020).
      'GET /wholesale-quotations/entry-helps',
    ],
  ],
  // WP-W1: Rate Cut opens TR_WH_SALE too (MDI_FORM.cs:8112-8118), and Tour Sales' CLEAR_DATA has its own "001"
  // (TR_TOUR_SALE.cs:9926-9934).
  // G14 (WP-W1): its own print, file list and Set (BtnPrint_Click :13654-13845, PrintVchSet :11929-11990).
  [
    'Cash / Bank/Rate Cut (price fixing)',
    [
      'GET /rate-cut/entry-helps',
      'GET /rate-cut/:vchNo/print',
      'GET /rate-cut/print-files',
      'POST /rate-cut/print-files',
      'POST /rate-cut/print-files/default',
    ],
  ],
  ['Sales/Tour / Approval Sale', ['GET /tour-sales/entry-helps']],
  [
    'Sales/Wholesale Sale Return',
    [
      'POST /sales/wholesale-sale-return',
      'GET /sales/wholesale-sale-return/:vchNo',
      'PUT /sales/wholesale-sale-return/:vchNo',
      'DELETE /sales/wholesale-sale-return/:vchNo',
    ],
  ],
];

/** Set, and a new print name, change PRINT_MAST: the edit right. */
export const WHOLESALE_UPDATE_POSTS = [
  'POST /wholesale-sales/print-files',
  'POST /wholesale-sales/print-files/default',
  'POST /rate-cut/print-files',
  'POST /rate-cut/print-files/default',
] as const;
