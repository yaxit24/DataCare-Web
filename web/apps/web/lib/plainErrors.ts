/**
 * What the screen says when a request has no answer, or an answer in the server's words (web-conditions.md). Every page
 * shows `body.message`, then `body.error`, so the plain text goes into `body.message` and no page needs a case of its own.
 */
export interface FailedRequest {
  /** A write the server can recognise when it is sent again (`GUARDED_COMMANDS`). */
  guarded: boolean;
  method: string;
  /** The book the request names (`coBook`), for a refusal that is about the book. */
  book?: string;
}

/** The book a request names, in its body or in its address. */
export function bookOfRequest(path: string, body: unknown): string | undefined {
  const asked = new URLSearchParams(path.split('?')[1] ?? '').get('coBook');
  if (asked?.trim()) return asked.trim();
  if (typeof body !== 'string') return undefined;
  try {
    const book = JSON.parse(body)?.coBook;
    return typeof book === 'string' && book.trim() ? book.trim() : undefined;
  } catch {
    return undefined;
  }
}

const STILL_THERE = 'Your entry is still on the screen.';

export function noAnswerMessage({ guarded, method }: FailedRequest): string {
  if (method === 'GET') return 'No answer from the server. Check the line and try again.';
  if (method === 'DELETE' && guarded)
    return 'No answer from the server. Check the line and press Delete again; nothing is deleted twice.';
  if (guarded)
    return `No answer from the server. ${STILL_THERE} Check the line and press Save again; it will not be saved twice.`;
  return 'No answer from the server, so it may or may not be done. Check the line, then look whether it is there before you do it again.';
}

const SIGNED_OUT = [
  'unauthenticated',
  'session-invalid',
  'invalid-token',
  'session-expired',
  'session-revoked',
];

// The desktop's own words, where the desktop has the same refusal (NextDm `DataCareNext`).
const NO_RIGHTS = 'You Have No Rights.....'; // TR_PURC.cs:5488
const NO_PRINT_RIGHTS = 'You Have No Print Rights.....'; // MS_ACCT.cs:6694
const NO_RECORD = 'No Record Found....'; // RP_GST.cs:2671
const TOO_LARGE = 'This print is too large for one PDF. Print a shorter period or fewer rows.';

/**
 * A sentence for each refusal a Lite operator can meet that the server sends as a bare code (Z10). The desktop's text
 * where it has the same refusal, else what to do. `book-unavailable` and `forbidden` are worded below (they name a book
 * or an action).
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
  'edition-unavailable': 'This screen is not part of the Lite edition.',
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
  'sales-return-not-found': NO_RECORD,
  'contra-not-found': NO_RECORD,
  'purchase-return-not-found': NO_RECORD,
  'bill-not-found': 'This Bill Record Is Not Found...', // TR_BILL_TO.cs:5708
  'tag-opening-not-found': NO_RECORD,
  'order-not-found': NO_RECORD,
  'no-bills': NO_RECORD,
  'tag-image-not-found': 'This tag has no image.',
  'no-zoom-target': 'This line has no voucher to open (the stock is merged).',
  'csv-not-emitted': 'The desktop makes no CSV for this section. Use Print or Excel.',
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

/** A code of ours: lower case words joined by hyphens. */
const isCode = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value);

/** A refusal's body with a text the operator can act on; a body that already has one is returned as it is. */
export function withPlainMessage(status: number, body: any, request: FailedRequest): any {
  // Fastify's own body for a thrown code is `{ error: 'Conflict', message: '<code>' }`: the code is the message then.
  const code = isCode(body?.error)
    ? body.error
    : isCode(body?.message) && body.message.includes('-')
      ? body.message
      : '';
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  // A message that only repeats the code (a scope refusal inside a save) says nothing either.
  const said = message !== '' && message !== code;
  const tell = (text: string) => ({ ...body, message: text });
  if (status === 401 && SIGNED_OUT.includes(code))
    return tell(
      request.method === 'GET'
        ? 'You are signed out. Sign in again in a new tab, then try again here.'
        : `You are signed out, and this was not saved. ${STILL_THERE} Sign in again in a new tab, to the same company and year, then press Save again here.`,
    );
  // A proxy's or a server's fault page: no code of ours (a code is lower case words joined by hyphens).
  if (status >= 500 && !code)
    return {
      error: 'server-error',
      message: request.guarded
        ? noAnswerMessage(request).replace(
            'No answer from the server.',
            'The server gave no proper answer.',
          )
        : 'The server could not finish this. Try again in a moment.',
    };
  if (said) return body;
  if (code === 'transaction-timeout')
    return tell('The server was busy and nothing was saved. Try again in a moment.');
  if (code === 'invalid-data') return tell('The database refused this entry. Nothing was saved.');
  // The book was taken out of use while the page was open (businessScope.ts `validateBook`, B359).
  if (code === 'book-unavailable')
    return tell(
      `${request.book ? `Book ${request.book}` : 'This book'} is not in use. Please select another book.`,
    );
  if (code === 'forbidden') return tell(body?.action === 'print' ? NO_PRINT_RIGHTS : NO_RIGHTS);
  if (Object.hasOwn(PLAIN_TEXT, code)) return tell(PLAIN_TEXT[code]);
  // Any other code without a sentence: say it in one, keeping the code for whoever is asked for help.
  if (code && status >= 500)
    return tell(
      `The server could not finish this (${code}). Try again in a moment; report it if it happens again.`,
    );
  if (code && status >= 400)
    return tell(
      `The server refused this (${code}).${request.method === 'GET' ? '' : ' Nothing was saved.'} Reload the page and try again; report it if it happens again.`,
    );
  return body;
}
