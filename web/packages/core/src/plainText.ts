/**
 * The plain sentences of the server's refusals, one list for the screens and for the pages the API sends to a tab (Z10,
 * Z10b).
 */
// The desktop's own words, where the desktop has the same refusal (NextDm `DataCareNext`).
export const NO_RIGHTS = 'You Have No Rights.....'; // TR_PURC.cs:5488
export const NO_PRINT_RIGHTS = 'You Have No Print Rights.....'; // MS_ACCT.cs:6694
const NO_RECORD = 'No Record Found....'; // RP_GST.cs:2671
const TOO_LARGE = 'This print is too large for one PDF. Print a shorter period or fewer rows.';

/**
 * A sentence for each refusal a Lite operator can meet that the server sends as a bare code (Z10). The desktop's text
 * where it has the same refusal, else what to do. `book-unavailable` and `forbidden` are worded where they are shown
 * (they name a book or an action). The screens (apps/web/lib/plainErrors.ts) and the API's page for a refused print in
 * a new tab (apps/api/src/modules/shared/refusalPage.ts) both read this one list (Z10b).
 */
export const PLAIN_TEXT: Readonly<Record<string, string>> = {
  'company-unavailable':
    'This company is not open to you any more. Sign out and open a company you may use.',
  'year-unavailable':
    'This year is not available for this company. Open the company again and choose another year.',
  'location-unavailable':
    'This location is not available to you. Open the company again and choose another location.',
  'scope-mismatch':
    'This page is for another company, location or year than the one now open. Nothing was saved. Reload the page.',
  'scope-incomplete': 'No company year is open. Open the company again, then try again.',
  'context-stale':
    'This page is for a company or year that is no longer open here. Nothing was saved. Reload the page.',
  'edition-unavailable': 'This screen is not part of your edition.',
  'missing-fields': 'Enter the company, the user name and the password.',
  'last-day-lock-invalid':
    'The last-day lock in Company > Settings is not set correctly. Ask the administrator to correct it, then open the company again.',
  'password-reset-required':
    'Your password must be changed first. Sign out and sign in again to change it.',
  'user-not-found': 'This user no longer exists. Reload the user list.',
  'invalid-form-rights':
    'The list of menus on this page is not the one of the server. Nothing was saved. Reload the page.',
  'account-not-found': 'Party Code not found.',
  'invalid-date': 'Date Not Valid...', // DC_Main.cs:1632
  'voucher-not-found': NO_RECORD,
  'sale-not-found': NO_RECORD,
  'invoice-not-found': NO_RECORD, // the Sales print of a bill that is gone (Z10b)
  'sales-return-not-found': NO_RECORD,
  'contra-not-found': NO_RECORD,
  'purchase-return-not-found': NO_RECORD,
  'bill-not-found': 'This Bill Record Is Not Found...', // TR_BILL_TO.cs:5708
  'tag-opening-not-found': NO_RECORD,
  'order-not-found': NO_RECORD,
  'no-bills': NO_RECORD,
  'tag-image-not-found': 'This tag has no image.',
  'no-zoom-target': 'This line has no voucher to open (the stock is merged).',
  'csv-not-emitted': 'This section has no CSV. Use Print or Excel.',
  'pdf-renderer-busy': 'The printer service is busy. Try again in a moment.',
  'pdf-render-timeout':
    'The print took too long and was stopped. Try again, or print a shorter period.',
  'pdf-renderer-unavailable':
    'Printing is not working on the server just now. Try again; report it if it goes on.',
  'pdf-too-large': TOO_LARGE,
  'html-too-large': TOO_LARGE,
  'report-too-large-for-pdf': TOO_LARGE,
  'order-report-spec-unavailable': 'The order print layout is missing on the server. Report it.',
  'internal-error':
    'The data refresh stopped on a server fault. Try again; report it if it happens again.',
  'session-command-conflict':
    'Another change was being saved at the same moment, so this one was not saved. Press Save again.',
  'preview-snapshot-conflict':
    'The data changed while the preview was being read. Press Preview again.',
  'book-data-type-unavailable':
    'This book is of the other data type and cannot be used here. Choose another book.',
  'data-type-not-allowed': 'You may not open this data type. Ask the administrator.',
  'feature-unavailable': 'This company does not use data types.',
};
