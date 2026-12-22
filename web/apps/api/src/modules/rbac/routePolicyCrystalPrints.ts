/**
 * The form and print routes of the Crystal-layout prints of G117 / G120, kept out of routePolicy.ts, which is at its
 * size cap. routePolicyTables.ts adds the form routes to EXTRA_FORM_ROUTES; routePolicy lists CRYSTAL_PRINT_ROUTES
 * again as print routes.
 *
 * Ledger Report. BtnPrint_Click refuses "You Have No Print Rights....." before either layout (RP_LEDR.cs:6101), so the
 * AcSummLdr and AcLedger exports take the Print right; their data routes are View routes like the screen's.
 * Stock Report. The InOut print (BtnDelete_Click :5855, btnOk_Click :5924-5976) never reads UserPrint, so its Excel is a
 * View route like item-ledger.pdf.
 */
export const CRYSTAL_PRINT_FORM_ROUTES: ReadonlyArray<readonly [string, readonly string[]]> = [
  [
    'Reports/Account Ledger',
    [
      'GET /reports/account-ledger/ac-summ-ldr',
      'GET /reports/account-ledger/ac-summ-ldr/export.pdf',
      'GET /reports/account-ledger/ac-summ-ldr/export.xlsx',
      'GET /reports/account-ledger/ac-ledger',
      // The Main button asks no right (BtnCancel_Click, RP_LEDR.cs:11648), so it is a View route.
      'GET /reports/account-ledger/main-ac-summ/export.pdf',
      'GET /reports/account-ledger/ac-ledger/export.pdf',
      'GET /reports/account-ledger/ac-ledger/export.xlsx',
    ],
  ],
  ['Reports/Stock Report', ['GET /reports/stock-report/item-ledger.xlsx']],
];

export const CRYSTAL_PRINT_ROUTES: readonly string[] = [
  'GET /reports/account-ledger/ac-summ-ldr/export.pdf',
  'GET /reports/account-ledger/ac-summ-ldr/export.xlsx',
  'GET /reports/account-ledger/ac-ledger/export.pdf',
  'GET /reports/account-ledger/ac-ledger/export.xlsx',
];
