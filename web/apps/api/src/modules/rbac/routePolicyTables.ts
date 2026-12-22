import { CRYSTAL_PRINT_FORM_ROUTES } from './routePolicyCrystalPrints.js';
import { GST_CASH_BANK_FORM_ROUTES } from './routePolicyGstCashBank.js';
import { WHOLESALE_FORM_ROUTES } from './routePolicyWholesale.js';

/**
 * Form routes kept out of routePolicy.ts, which is at its size cap, grouped by the table they were extracted into.
 * routePolicy registers every entry with its own `route()`, so each path is still checked for a known form and for
 * duplicates there; a form may appear in several tables.
 */

/** WP-R1: the Ledger Report's form defaults and voucher zoom, and the Tag Stock data checks (G56). */
const REPORT_FORM_ROUTES: ReadonlyArray<readonly [string, readonly string[]]> = [
  [
    'Reports/Account Ledger',
    [
      // The form defaults (RP_LEDR.cs:4595-4596: From = the year opening, To = today) and the voucher zoom of a
      // Detail / Voucher Summary row (RP_LEDR.cs:10624-11119).
      'GET /reports/account-ledger/defaults',
      'GET /reports/account-ledger/zoom',
    ],
  ],
  [
    // The data checks of the form's difference panel and its repairs (RP_TAG.cs:9746-10185, :10669-10692).
    'Reports/Tag-Stock Report',
    ['GET /reports/tag-stock/checks', 'POST /reports/tag-stock/adjust'],
  ],
];

/** The helps of the Purchase Rtn (TR_KR_ISU.cs:6582-6830) and Contra (TR_CONTRA.cs) forms. */
const VOUCHER_HELP_ROUTES: ReadonlyArray<readonly [string, readonly string[]]> = [
  [
    'Purchase/Purchase Return',
    ['GET /purchase-returns/purchase-bills', 'GET /purchase-returns/item-stock'],
  ],
  ['Cash / Bank/Contra', ['GET /contra/entry-helps']],
];

export const EXTRA_FORM_ROUTES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ...WHOLESALE_FORM_ROUTES,
  ...REPORT_FORM_ROUTES,
  ...VOUCHER_HELP_ROUTES,
  // WP-R3: the Cash Bank report (B02) and the Gst Report with its statutory prints (G57).
  ...GST_CASH_BANK_FORM_ROUTES,
  // G117 / G120: the Ledger Report AcSummLdr and AcLedger prints, the Stock Report InOut Excel.
  ...CRYSTAL_PRINT_FORM_ROUTES,
];
