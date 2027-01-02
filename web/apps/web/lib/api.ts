'use client';

import {
  createPageContextGuard,
  pageContextHeaders,
  parseBrowserSessionContext,
  PageContextError,
  type PageContextTicket,
} from './pageContext';
import { notifyYearCarried, YEAR_CARRIED_HEADER } from './carriedYear';
import { notifyDataChanged } from './dataChanged';
import { createOpenedVersions } from './openedVersions';
import {
  bookOfRequest,
  noAnswerMessage,
  withPlainMessage,
  type FailedRequest,
} from './plainErrors';
import { keptScreens } from './keptScreens';
import { fillsTheEntry, pendingLookups, type LookupEnd } from './pendingLookups';
import { createSaveLedger, guardedAddress, SaveUnderWayError } from './saveCommand';
import { refreshTokens } from './refreshLock';
export { PageContextError } from './pageContext';
export type { BrowserSessionContext, PageContextState, PageContextTicket } from './pageContext';

export type Json = Record<string, any>;

/** Refusals whose `message` is the text to show everywhere, also where a screen shows only the error's own text. */
const PLAIN = [
  'company-busy',
  'transaction-timeout',
  'no-answer',
  'server-error',
  'save-under-way',
  'sign-in-elsewhere',
  'idempotency-key-reused',
];

export class ApiError extends Error {
  status: number;
  body: any;
  constructor(message: string, status: number, body: any) {
    super(
      PLAIN.includes(body?.error) && typeof body?.message === 'string' && body.message.trim()
        ? body.message
        : message,
    );
    this.status = status;
    this.body = body;
  }
}

/**
 * The error of a refusal, its body given a sentence by `withPlainMessage`; a sentence supplied there is also the error's
 * own text, so a screen that shows only that text reads it too.
 */
function refusal(
  status: number,
  body: any,
  request: FailedRequest,
  fallback: (told: any) => string,
): ApiError {
  const told = withPlainMessage(status, body, request);
  const supplied = told !== body && typeof told?.message === 'string' ? told.message : '';
  return new ApiError(supplied || fallback(told), status, told);
}

const page = createPageContextGuard();
export const getPageContextState = page.read;
export const subscribePageContext = page.subscribe;
export const pinPageContext = page.observe;
/** Freeze retained drafts after an unconfirmed company-selection outcome; never adopt a guess. */
export const pausePageContextForSelection = page.pauseForSelection;
/** Device/result leases share the same page identity without exposing it in BusinessScope. */
export const capturePageContextTicket = page.capture;
export const assertPageContextTicket = page.assertCurrent;
/** Call only when the operator explicitly navigates away/discards the old page. */
export const resetPageContextForNavigation = page.resetForNavigation;

/** Who works on this page, from its own `/me`: a new sign-in continues the page only for the same one. */
let worker: string | null = null;
const workerOf = (me: any): string | null =>
  typeof me?.user === 'string' && typeof me?.tenantKey === 'string'
    ? JSON.stringify([me.tenantKey, me.user, me.dataType ?? ''])
    : null;
/** The ticket that replaced an older one after a new sign-in, so a request sent with the old one can go again. */
let continued: { from: number; to: PageContextTicket } | null = null;
let continuing: { from: number; done: Promise<PageContextTicket | null> } | null = null;

const signInElsewhere = () =>
  new ApiError('sign-in-elsewhere', 409, {
    error: 'sign-in-elsewhere',
    message:
      'You are signed in again, but for another company, year or user. Nothing was saved. Choose the same company and year in the other tab, then press Save again here.',
  });

/**
 * The login ended while a voucher was being entered, and the user signed in again in another tab. The server now refuses
 * this page's old session; when the new one belongs to the same user, company, location, year and data type, the page goes
 * on with it and the entry can be saved. Null when the page's context really changed (it is frozen, as before).
 */
async function continueAfterSignIn(ticket: PageContextTicket): Promise<PageContextTicket | null> {
  const old = ticket.context;
  if (!old || !worker) return null;
  if (continuing?.from === ticket.revision) return continuing.done;
  const done = (async () => {
    const readMe = () => fetch('/api/me', { credentials: 'include' });
    let response = await readMe();
    if (response.status === 401) {
      await refreshTokens({ 'content-type': 'application/json' });
      response = await readMe();
    }
    if (!response.ok) return null;
    const me = await readBody(response);
    page.assertCurrent(ticket);
    const next = parseBrowserSessionContext(me?.context);
    // The same session with another epoch is a company change made in another tab: the page stays frozen.
    if (!next || next.sessionId === old.sessionId) return null;
    if (
      workerOf(me) !== worker ||
      next.coCode !== old.coCode ||
      next.lcCode !== old.lcCode ||
      next.coYear !== old.coYear
    )
      throw signInElsewhere();
    page.continueWith(ticket, next);
    const to = page.capture();
    continued = { from: ticket.revision, to };
    return to;
  })();
  const flight = { from: ticket.revision, done };
  continuing = flight;
  const finish = () => {
    if (continuing === flight) continuing = null;
  };
  void done.then(finish, finish);
  return done;
}

interface RefreshResult {
  ok: boolean;
  /** The refresh itself had no answer: the user is not signed out, the line is down. */
  noAnswer?: boolean;
  /** The page went on with a new sign-in's session. */
  continuedTicket?: PageContextTicket;
  /** Only unbound /me bootstrap can use a newly established ticket. */
  bootstrapTicket?: PageContextTicket;
}
interface RefreshFlight {
  ticket: PageContextTicket;
  promise: Promise<RefreshResult>;
}
let refreshInFlight: RefreshFlight | null = null;
const routeOf = (path: string) => path.split('?', 1)[0];
const isExplicitAuthControl = (path: string) =>
  ['/auth/login', '/auth/logout'].includes(routeOf(path) ?? '');
function headersFor(opts: RequestInit, ticket: PageContextTicket | null): Headers {
  const headers = new Headers(opts.headers);
  if (!headers.has('content-type')) headers.set('content-type', 'application/json');
  // Request options cannot override the page's captured authority.
  headers.delete('x-session-context-id');
  headers.delete('x-session-context-epoch');
  if (ticket)
    for (const [key, value] of Object.entries(pageContextHeaders(ticket))) headers.set(key, value);
  return headers;
}
async function readBody(response: Response): Promise<any> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { error: text };
  }
}
function observeContext(body: any): PageContextTicket {
  const state = page.observe(body?.context);
  if (state.status !== 'ready') throw new PageContextError('context-stale');
  return page.capture();
}
/**
 * A data-type switch bumps the session epoch, so every request this page still has in flight answers 401. Their
 * token refresh would race the switch and the reload that follows: it spends the refresh token the new page is
 * about to use, the server reads that as a reuse and revokes the session (the operator lands on the login
 * screen). The page is about to be replaced, so it must not refresh while a switch is under way.
 */
let refreshHeldForReload = false;
export const holdRefreshForReload = (held: boolean) => {
  refreshHeldForReload = held;
};
async function refreshAccess(ticket: PageContextTicket): Promise<RefreshResult> {
  page.assertCurrent(ticket);
  if (refreshHeldForReload) return { ok: false };
  if (refreshInFlight?.ticket.revision === ticket.revision) return refreshInFlight.promise;
  const promise = (async (): Promise<RefreshResult> => {
    try {
      const response = await refreshTokens(headersFor({}, ticket));
      const body = await readBody(response);
      page.assertCurrent(ticket);
      if (!response.ok) {
        if (response.status === 409 && body?.error === 'context-stale') {
          const next = await continueAfterSignIn(ticket);
          if (next) return { ok: true, continuedTicket: next };
          page.reject(ticket);
        }
        return { ok: false };
      }
      const next = observeContext(body);
      return { ok: true, ...(ticket.context === null ? { bootstrapTicket: next } : {}) };
    } catch (error) {
      if (error instanceof PageContextError || error instanceof ApiError) throw error;
      page.assertCurrent(ticket);
      return { ok: false, noAnswer: true };
    }
  })();
  const flight = { ticket, promise };
  refreshInFlight = flight;
  const finish = () => {
    if (refreshInFlight === flight) refreshInFlight = null;
  };
  void promise.then(finish, finish);
  return promise;
}

async function call<T = any>(
  path: string,
  opts: RequestInit = {},
  retry = true,
  captured?: PageContextTicket | null,
): Promise<T> {
  const method = (opts.method ?? 'GET').toUpperCase();
  const request: FailedRequest = { method, guarded: guardedAddress(method, path) !== null };
  const ticket =
    captured === undefined ? (isExplicitAuthControl(path) ? null : page.capture()) : captured;
  if (ticket) page.assertCurrent(ticket);
  let res: Response;
  let body: any;
  try {
    res = await fetch('/api' + path, {
      ...opts,
      credentials: 'include',
      headers: headersFor(opts, ticket),
    });
    body = await readBody(res);
  } catch (error) {
    if (ticket) page.assertCurrent(ticket);
    throw noAnswer(request);
  }
  const stale = ticket && res.status === 409 && body?.error === 'context-stale';
  if (stale && continued?.from === ticket.revision) return call<T>(path, opts, retry, continued.to);
  if (ticket) page.assertCurrent(ticket);
  if (!res.ok) {
    if (stale) {
      const next = await continueAfterSignIn(ticket);
      if (next) return call<T>(path, opts, retry, next);
      page.reject(ticket);
    }
    const refreshable =
      retry &&
      ticket !== null &&
      res.status === 401 &&
      !['/auth/login', '/auth/refresh', '/auth/logout'].includes(routeOf(path) ?? '');
    if (refreshable && ticket) {
      const refreshed = await refreshAccess(ticket);
      if (refreshed.continuedTicket) return call<T>(path, opts, false, refreshed.continuedTicket);
      if (refreshed.noAnswer) throw noAnswer(request);
      if (refreshed.ok) {
        // The only new-identity retry is a still-unbound, read-only /me bootstrap.
        // Other requests retain their original ticket and exact body bytes.
        const next =
          ticket.context === null && routeOf(path) === '/me' && refreshed.bootstrapTicket
            ? refreshed.bootstrapTicket
            : ticket;
        page.assertCurrent(next);
        return call<T>(path, opts, false, next);
      }
    }
    if (isExplicitAuthControl(path) && res.status < 500)
      throw new ApiError(body?.error || res.statusText, res.status, body);
    throw refusal(
      res.status,
      body,
      { ...request, book: bookOfRequest(path, opts.body) },
      (told) => told?.error || res.statusText,
    );
  }
  if (ticket && routeOf(path) === '/me') worker = workerOf(body) ?? worker;
  if (ticket && ['/me', '/auth/refresh'].includes(routeOf(path) ?? '')) observeContext(body);
  // U30: a successful write tells the read-only displays (the party balance banner) to read again.
  if (method !== 'GET') {
    notifyDataChanged();
    notifyYearCarried(res.headers.get(YEAR_CARRIED_HEADER));
  }
  // /context/select is an intentional transition; its caller owns explicit navigation.
  return body as T;
}

/** Status 503, as every other answer that leaves the outcome open. */
const noAnswer = (request: FailedRequest) =>
  new ApiError('no-answer', 503, { error: 'no-answer', message: noAnswerMessage(request) });

const openedVersions = createOpenedVersions();
const saves = createSaveLedger();
/** The operator left the screen: its unfinished Saves are over, a new screen starts with new keys. */
export const leaveSaves = () => saves.reset(keptScreens.keepsKeyOf);

/** Every write: a guarded one carries its key, waits for its own first press, and is sent again under the same key. */
function write<T>(
  method: string,
  path: string,
  body?: Json,
  pageKey?: string,
  owner = keptScreens.owner(),
): Promise<T> {
  const sent = method === 'POST' ? body : openedVersions.bodyFor(owner, path, body);
  const text = JSON.stringify(sent ?? {});
  const send = (key?: string) =>
    call<T>(path, {
      method,
      body: text,
      ...(key === undefined ? {} : { headers: { 'idempotency-key': key } }),
    });
  const address = guardedAddress(method, path);
  if (!address) return send(pageKey);
  return saves
    .run<T>(
      keptScreens.saveName(owner, address),
      `${path}\n${text}`,
      send,
      (error) => error instanceof ApiError && error.body?.error === 'idempotency-key-reused',
      pageKey,
    )
    .then(
      (answer) => {
        openedVersions.written(owner, path, sent);
        // Its screen was left and has closed: nothing there may print or go back to a report any more.
        if (keptScreens.saved(owner, address, answer)) return new Promise<T>(() => {});
        return answer;
      },
      (error: unknown) => {
        if (error instanceof SaveUnderWayError)
          throw new ApiError('save-under-way', 409, {
            error: 'save-under-way',
            message: error.message,
          });
        throw error;
      },
    );
}

const read = async <T>(
  p: string,
  owner = keptScreens.owner(),
  waitedFor = fillsTheEntry(p),
): Promise<T> => {
  const end = waitedFor ? pendingLookups.start(owner) : () => {};
  let ended: LookupEnd = 'failed';
  try {
    const answer = await call<T>(p);
    openedVersions.opened(owner, p, answer);
    ended = 'answered';
    return answer;
  } catch (error) {
    if (error instanceof ApiError && [400, 404, 409, 422].includes(error.status)) ended = 'refused';
    throw error;
  } finally {
    // After the caller's own `then`, so what it asks next counts as well.
    setTimeout(() => end(ended), 0);
  }
};
export const get = <T = any>(p: string) => read<T>(p);
/** A question that only offers something, as the list under a box being typed in: keys and Save do not wait for it. */
export const getAside = <T = any>(p: string) => read<T>(p, undefined, false);
/** Bootstrap-only retry for overlapping /me loads; never retries a business draft. */
export async function loadPageSession<T = any>(): Promise<T> {
  try {
    return await get<T>('/me');
  } catch (error) {
    if (
      !(error instanceof PageContextError) ||
      error.code !== 'context-response-obsolete' ||
      page.read().status !== 'ready'
    )
      throw error;
    return get<T>('/me');
  }
}

export const post = <T = any>(p: string, b?: Json) => write<T>('POST', p, b);
/**
 * A voucher create carrying the draft's Idempotency-Key (lib/idempotencyKey.ts). The token-refresh retry above
 * resends the same headers, so it cannot post twice either.
 */
export const postCommand = <T = any>(p: string, b: Json, idempotencyKey: string) =>
  write<T>('POST', p, b, idempotencyKey);
export const put = <T = any>(p: string, b?: Json) => write<T>('PUT', p, b);
export const del = <T = any>(p: string, b?: Json) => write<T>('DELETE', p, b);
/**
 * The same requests for screen `owner` (lib/screenApi.ts). The functions above count for the screen that is open when they
 * are sent; a form that waits for something between the press of Save and its request may have been left by then.
 */
export const requestsOf = (owner: number | null) => ({
  get: <T = any>(p: string) => read<T>(p, owner),
  post: <T = any>(p: string, b?: Json) => write<T>('POST', p, b, undefined, owner),
  postCommand: <T = any>(p: string, b: Json, idempotencyKey: string) =>
    write<T>('POST', p, b, idempotencyKey, owner),
  put: <T = any>(p: string, b?: Json) => write<T>('PUT', p, b, undefined, owner),
  del: <T = any>(p: string, b?: Json) => write<T>('DELETE', p, b, undefined, owner),
});
export type ScreenApi = ReturnType<typeof requestsOf>;

/** A context-safe binary response and its server-suggested, path-safe filename. */
export interface BinaryDownload {
  blob: Blob;
  filename: string;
}

export function filenameFromContentDisposition(value: string | null): string {
  const extended = value?.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)?.[1];
  const ordinary = value?.match(/filename\s*=\s*(?:"([^"]*)"|([^;\s]*))/i);
  let candidate = extended ?? ordinary?.[1] ?? ordinary?.[2] ?? 'download';
  try {
    candidate = decodeURIComponent(candidate);
  } catch {
    candidate = 'download';
  }
  candidate = candidate.replaceAll('\\', '/').split('/').at(-1) ?? '';
  candidate = candidate
    .replace(/[\u0000-\u001f\u007f]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  return candidate.slice(0, 180) || 'download';
}

/** Read exact binary bytes and filename with page guards; no retry or error-body download. */
export async function getDownload(
  path: string,
  read: (response: Response) => Promise<Blob> = (response) => response.blob(),
): Promise<BinaryDownload> {
  const ticket = page.capture();
  try {
    const response = await fetch('/api' + path, {
      credentials: 'include',
      headers: headersFor({}, ticket),
    });
    page.assertCurrent(ticket);
    if (!response.ok) {
      const body = await readBody(response);
      page.assertCurrent(ticket);
      if (response.status === 409 && body?.error === 'context-stale') page.reject(ticket);
      throw refusal(
        response.status,
        body,
        { method: 'GET', guarded: false, book: bookOfRequest(path, undefined) },
        (told) => told?.error || response.statusText,
      );
    }
    const filename = filenameFromContentDisposition(response.headers.get('content-disposition'));
    const blob = await read(response);
    page.assertCurrent(ticket);
    return { blob, filename };
  } catch (error) {
    page.assertCurrent(ticket);
    throw error;
  }
}

/** Backward-compatible exact-byte helper for existing callers. */
export async function getBlob(path: string): Promise<Blob> {
  return (await getDownload(path)).blob;
}

/** Export an array of row objects to a downloaded CSV (client-side, no server). */
export function downloadCsv(rows: Record<string, any>[], filename: string): void {
  if (!rows || !rows.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v: any): string => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Download a PDF the server builds, only while the captured page context remains current.
 *
 * `path` is an API path (`/reports/sales-register/export.pdf?…`, `/estimate/pdf`). The browser never sends
 * HTML: the server builds every document from its own data (N54). A POST sends typed input as JSON.
 */
export async function downloadPdf(
  path: string,
  filename: string,
  init?: { method: 'POST'; body: unknown },
): Promise<string> {
  await downloadServerFile(path, filename, 'pdf', init);
  // U489: a file that only goes to the downloads opens nothing, so the screen says its name.
  return `${filename}.pdf is in the browser's downloads.`;
}

/**
 * Download a CSV the server builds from the report's own builder (`/reports/<slug>/export.csv?…`), as a file of this
 * page. A document opened in a new window is not a download of this page, and the export must carry the server's
 * totals rows, which the on-screen rows alone do not.
 */
export async function downloadServerCsv(path: string, filename: string): Promise<void> {
  return downloadServerFile(path, filename, 'csv');
}

async function downloadServerFile(
  path: string,
  filename: string,
  extension: 'pdf' | 'csv',
  init?: { method: 'POST'; body: unknown },
): Promise<void> {
  const ticket = page.capture();
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init?.method ?? 'GET',
      credentials: 'include',
      headers: headersFor({}, ticket),
      ...(init ? { body: JSON.stringify(init.body) } : {}),
    });
    page.assertCurrent(ticket);
    if (!res.ok) {
      const body = await readBody(res);
      page.assertCurrent(ticket);
      if (res.status === 409 && body?.error === 'context-stale') page.reject(ticket);
      const method = init?.method ?? 'GET';
      throw refusal(
        res.status,
        body,
        {
          method,
          guarded: false,
          book: bookOfRequest(path, init ? JSON.stringify(init.body) : undefined),
        },
        () => `${extension} failed`,
      );
    }
    const blob = await res.blob();
    page.assertCurrent(ticket);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.${extension}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    page.assertCurrent(ticket);
    throw error;
  }
}
