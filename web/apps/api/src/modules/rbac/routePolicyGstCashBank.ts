/**
 * The form routes of the Cash Bank report (RP_CASH_BANK, B02) and the Gst Report (RP_GST, G57), kept out of
 * routePolicy.ts, which is over its size budget and may not grow. routePolicyTables.ts adds them to EXTRA_FORM_ROUTES,
 * which routePolicy registers with its own `route()`, and routePolicy lists GST_CASH_BANK_PRINT_ROUTES again as print
 * routes, as it does for routePolicyDataRefresh.ts.
 *
 * Cash Bank. The screen, its two helps and the AcLedger print are View routes: BtnPrint_Click tests no right
 * (RP_CASH_BANK.cs:3461). Excel reads UserPrint and refuses with "You Have No Print Rights....." (:2389, :2540); its CSV
 * sibling and the old generic PDF address, which now serves the print, need the same Print right.
 *
 * Gst Report. RP_GST never tests UserPrint on the Gstr 1, Gstr 2 and Gstr 3 buttons (RP_GST.cs:1758, :1997, :2162;
 * `UserPrint` is read at :1501 and never used), so the statutory print is a View route; the exports the screen already
 * had keep the Print right.
 */
export const GST_CASH_BANK_FORM_ROUTES: ReadonlyArray<readonly [string, readonly string[]]> = [
  [
    'Reports/Cash / Bank Book',
    [
      'GET /reports/cash-book',
      'GET /reports/cash-book/accounts',
      'GET /reports/cash-book/books',
      'GET /reports/cash-book/zoom',
      'GET /reports/cash-book/print',
      'GET /reports/cash-book/export.pdf',
      'GET /reports/cash-book/export.xlsx',
      'GET /reports/cash-book/export.csv',
    ],
  ],
  [
    'Reports/GST Report',
    [
      'GET /reports/gst-report',
      'GET /reports/gst-report/print',
      'GET /reports/gst-report/export.csv',
      'GET /reports/gst-report/export.xlsx',
      'GET /reports/gst-report/export.pdf',
      'GET /reports/gst-report/workbook.xlsx',
    ],
  ],
];

/** The routes of those two forms that need the Print right. */
export const GST_CASH_BANK_PRINT_ROUTES = [
  'GET /reports/cash-book/export.pdf',
  'GET /reports/cash-book/export.xlsx',
  'GET /reports/cash-book/export.csv',
  'GET /reports/gst-report/export.csv',
  'GET /reports/gst-report/export.xlsx',
  'GET /reports/gst-report/export.pdf',
  'GET /reports/gst-report/workbook.xlsx',
] as const;
