import { APP_NAME, NO_PRINT_RIGHTS, NO_RIGHTS, PLAIN_TEXT } from '@datacare/core';

/**
 * A refused print opened in a tab of its own (Z10b, decided by the Mac, 1 Jan 2027). `openDocument` (apps/web/lib/openDocument.ts)
 * points a new tab at a PDF, HTML, XLSX or CSV route; a refusal there used to show its JSON body, such as
 * `{"error":"pdf-renderer-busy","retryable":true}`. When the request is a page the browser navigates to, the API sends a
 * plain HTML page instead: the same status, the same sentence as the screens show (`PLAIN_TEXT` in @datacare/core), and
 * no code, table name or stack. A call of the app's own code (fetch, `Accept: application/json`) gets its JSON as before.
 */

type Headers = Record<string, string | string[] | undefined>;

const header = (headers: Headers, name: string): string => {
  const value = headers[name];
  return (Array.isArray(value) ? value.join(',') : (value ?? '')).toLowerCase();
};

/**
 * A request the browser makes to show a page: a navigation of a tab or frame. The fetch metadata decides where the
 * browser sends it; a script's fetch (`Sec-Fetch-Mode: cors` or `same-origin`) is never a navigation, whatever it accepts.
 * Without the metadata (an older browser), a request that accepts HTML is one.
 */
export function asksForPage(headers: Headers): boolean {
  const mode = header(headers, 'sec-fetch-mode');
  if (mode) return mode === 'navigate';
  const dest = header(headers, 'sec-fetch-dest');
  if (dest) return dest === 'document' || dest === 'iframe';
  return header(headers, 'accept').includes('text/html');
}

/** A code of ours: lower case words joined by hyphens. */
const isCode = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value);

// A print tab reloaded after the access cookie expired (~15 min) gets a 401 while the user is still signed in elsewhere.
export const SIGNED_OUT_PAGE = `This page can no longer be shown. Go back to ${APP_NAME} and print again; if you are signed out, sign in first.`;
const SERVER_FAULT = 'The server could not finish this. Try again; report it if it happens again.';
const REFUSED = 'The server refused this. Go back and try again; report it if it happens again.';

/** The sentence of a refusal's page: the server's own sentence, else the one of its code, else a plain one without the code. */
export function refusalSentence(status: number, body: unknown): string {
  const b = (body ?? {}) as Record<string, unknown>;
  // Fastify's own body for a thrown code is `{ error: 'Conflict', message: '<code>' }`: the code is the message then.
  const code = isCode(b.error)
    ? b.error
    : isCode(b.message) && b.message.includes('-')
      ? b.message
      : '';
  if (status === 401) return SIGNED_OUT_PAGE;
  const known = Object.hasOwn(PLAIN_TEXT, code) ? PLAIN_TEXT[code] : undefined;
  // A fault of the server: only words of the list, never its own text.
  if (status >= 500) return known ?? SERVER_FAULT;
  const message = typeof b.message === 'string' ? b.message.trim() : '';
  // A sentence of a route (the screens show it first too); not a code, and nothing that reads like a trace.
  if (message && message !== code && !isCode(message) && !/[\n{}<>]|\bat\s+\S+:\d+/.test(message))
    return message;
  if (code === 'forbidden') return b.action === 'print' ? NO_PRINT_RIGHTS : NO_RIGHTS;
  return known ?? REFUSED;
}

const escapeHtml = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/** The page: one sentence, a way to sign in when signed out; no script, no address outside the app (documentPolicy.ts). */
export function refusalPage(status: number, sentence: string): string {
  const signIn = status === 401 ? '<p><a href="/login">Sign in</a></p>' : '';
  return (
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1"><title>${APP_NAME}</title>` +
    '<style>body{font:16px/1.5 system-ui,Arial,sans-serif;color:#222;max-width:40rem;margin:3rem auto;padding:0 1rem}' +
    'h1{font-size:1.25rem}</style></head>' +
    `<body><h1>${APP_NAME}</h1><p role="alert">${escapeHtml(sentence)}</p>${signIn}</body></html>`
  );
}

const isJson = (contentType: unknown): boolean =>
  /^application\/json\b/i.test(String(contentType ?? ''));

/**
 * The page in place of a refusal's JSON, or null to send the reply as it is: only a refusal (4xx/5xx) with a JSON body, of
 * a GET or HEAD the browser navigates to.
 */
export function refusalPageFor(
  request: { method: string; headers: Headers },
  status: number,
  contentType: unknown,
  payload: unknown,
): string | null {
  if (status < 400 || (request.method !== 'GET' && request.method !== 'HEAD')) return null;
  if (!isJson(contentType) || !asksForPage(request.headers)) return null;
  let body: unknown = {};
  if (typeof payload === 'string' || Buffer.isBuffer(payload)) {
    try {
      body = JSON.parse(payload.toString());
    } catch {
      body = {};
    }
  } else if (payload !== null && payload !== undefined) return null; // a stream: not a refusal body
  return refusalPage(status, refusalSentence(status, body));
}
