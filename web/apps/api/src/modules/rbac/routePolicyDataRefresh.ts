/**
 * The Data Refresh routes (`MS_UPDATE`, Company > Data Refresh), kept out of routePolicy.ts, which is over its size
 * budget and may not grow. routePolicy registers them under the form 'Utilities/Data Refresh' with its own `route()` and
 * lists them again as print routes.
 *
 * MS_UPDATE.cs:2042-2050, :2338, :2675: the six Data Refresh actions read USER_SET under the caption Data Refresh and need
 * its Print right ("You Have No Print Rights....."). The owner chose one Print boundary for all six (G225). They run the
 * same registered repairs as the admin-only Data Repair console, restricted to those six.
 */
export const DATA_REFRESH_PRINT_ROUTES = [
  'GET /utilities/data-refresh/operations',
  // A pure check (Stock, Old Field), read over GET so that looking at it writes nothing, not even the request audit.
  'GET /utilities/data-refresh/checks/:id',
  'POST /utilities/data-refresh/:id/preview',
  'POST /utilities/data-refresh/:id/apply',
  'GET /utilities/data-refresh/runs',
  // Account check-and-repair's and the Stock check's per-voucher lists, a page at a time (same Print boundary).
  'GET /utilities/data-refresh/account/:family/vouchers',
  'GET /utilities/data-refresh/stock/:area/vouchers',
  // Undo of an applied run (WP-D3, G48): the same Print boundary as the apply it reverses.
  'POST /utilities/data-refresh/runs/:runId/undo',
] as const;
