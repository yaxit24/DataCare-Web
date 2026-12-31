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

const SIGNED_OUT = ['unauthenticated', 'session-invalid', 'invalid-token'];

/** A refusal's body with a text the operator can act on; a body that already has one is returned as it is. */
export function withPlainMessage(status: number, body: any, request: FailedRequest): any {
  const code = typeof body?.error === 'string' ? body.error : '';
  const said = typeof body?.message === 'string' && body.message.trim() !== '';
  if (status === 401 && SIGNED_OUT.includes(code))
    return {
      ...body,
      message:
        request.method === 'GET'
          ? 'You are signed out. Sign in again in a new tab, then try again here.'
          : `You are signed out, and this was not saved. ${STILL_THERE} Sign in again in a new tab, to the same company and year, then press Save again here.`,
    };
  if (code === 'transaction-timeout' && !said)
    return {
      ...body,
      message: 'The server was busy and nothing was saved. Try again in a moment.',
    };
  if (code === 'invalid-data' && !said)
    return { ...body, message: 'The database refused this entry. Nothing was saved.' };
  // The book was taken out of use while the page was open (businessScope.ts `validateBook`, B359).
  if (code === 'book-unavailable' && !said)
    return {
      ...body,
      message: `${request.book ? `Book ${request.book}` : 'This book'} is not in use. Please select another book.`,
    };
  // A proxy's or a server's fault page: no code of ours (a code is lower case words joined by hyphens).
  if (status >= 500 && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(code))
    return {
      error: 'server-error',
      message: request.guarded
        ? noAnswerMessage(request).replace(
            'No answer from the server.',
            'The server gave no proper answer.',
          )
        : 'The server could not finish this. Try again in a moment.',
    };
  return body;
}
