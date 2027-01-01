import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import {
  asksForPage,
  refusalPage,
  refusalPageFor,
  refusalSentence,
} from '../src/modules/shared/refusalPage.js';

/** Z10b: which requests get a page in place of a refusal's JSON, and what the page says. */
const TAB = {
  accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-dest': 'document',
};
const JSON_TYPE = 'application/json; charset=utf-8';

describe('a navigation, not a call of the app', () => {
  it('is told by the fetch metadata first', () => {
    expect(asksForPage(TAB)).toBe(true);
    expect(asksForPage({ ...TAB, 'sec-fetch-dest': 'iframe' })).toBe(true);
    // A script's fetch that happens to accept HTML stays a call.
    expect(asksForPage({ accept: 'text/html', 'sec-fetch-mode': 'cors' })).toBe(false);
    expect(asksForPage({ accept: 'application/json', 'sec-fetch-mode': 'same-origin' })).toBe(
      false,
    );
  });
  it('is told by Accept when the browser sends no metadata', () => {
    expect(asksForPage({ accept: 'text/html,*/*' })).toBe(true);
    expect(asksForPage({ accept: 'application/json' })).toBe(false);
    expect(asksForPage({ accept: '*/*' })).toBe(false);
    expect(asksForPage({})).toBe(false);
  });
});

describe('the sentence of the page', () => {
  it('is the one list of @datacare/core for a bare code', () => {
    expect(refusalSentence(503, { error: 'pdf-renderer-busy', retryable: true })).toBe(
      'The printer service is busy. Try again in a moment.',
    );
    expect(refusalSentence(404, { error: 'voucher-not-found' })).toBe('No Record Found....');
    expect(refusalSentence(404, { error: 'invoice-not-found' })).toBe('No Record Found....');
    expect(
      refusalSentence(409, { statusCode: 409, error: 'Conflict', message: 'scope-mismatch' }),
    ).toMatch(/^This page is for another company/);
  });
  it('signs out on any 401', () => {
    for (const error of ['unauthenticated', 'session-expired', 'session-revoked'])
      expect(refusalSentence(401, { error })).toBe(
        'This page can no longer be shown. Go back to HemaCloud and print again; if you are signed out, sign in first.',
      );
  });
  it("uses the desktop's words for a missing right, and a route's own sentence", () => {
    expect(refusalSentence(403, { error: 'forbidden', action: 'print' })).toBe(
      'You Have No Print Rights.....',
    );
    expect(refusalSentence(403, { error: 'forbidden', action: 'view' })).toBe(
      'You Have No Rights.....',
    );
    expect(refusalSentence(403, { error: 'forbidden', message: 'Ask the owner.' })).toBe(
      'Ask the owner.',
    );
  });
  it('never shows a code, a trace or a fault of the server in its own words', () => {
    const fallback = refusalSentence(400, { error: 'invalid-query' });
    expect(fallback).not.toContain('invalid-query');
    expect(fallback).toMatch(/^The server refused this\./);
    expect(
      refusalSentence(500, { error: 'Internal Server Error', message: 'relation "SL_DATA" x' }),
    ).not.toContain('SL_DATA');
    expect(refusalSentence(500, { error: 'route-policy-missing' })).not.toContain('route');
    expect(refusalSentence(400, { message: 'Error: x\n    at f (a.js:1:2)' })).not.toContain(
      'at f',
    );
    expect(refusalSentence(400, 'not an object')).toMatch(/^The server refused this\./);
  });
});

describe('the page', () => {
  it('escapes its sentence and holds nothing from outside', () => {
    const page = refusalPage(400, '<script>alert("x")</script> & co');
    expect(page).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; co');
    expect(page).not.toContain('<script');
    expect(page).not.toMatch(/https?:|src=/);
    expect(page).toContain('<title>HemaCloud</title>');
    expect(page).not.toContain('/login');
    expect(
      refusalPage(
        401,
        'This page can no longer be shown. Go back to HemaCloud and print again; if you are signed out, sign in first.',
      ),
    ).toContain('<a href="/login">Sign in</a>');
  });
});

describe('the hook decides', () => {
  const tab = { method: 'GET', headers: TAB };
  const busy = JSON.stringify({ error: 'pdf-renderer-busy', retryable: true });
  it('a refused GET of a tab with a JSON body becomes a page', () => {
    expect(refusalPageFor(tab, 503, JSON_TYPE, busy)).toContain('The printer service is busy.');
    expect(refusalPageFor(tab, 503, JSON_TYPE, Buffer.from(busy))).toContain('busy');
  });
  it('anything else is sent as it is', () => {
    expect(refusalPageFor(tab, 200, JSON_TYPE, '{}')).toBeNull();
    expect(refusalPageFor(tab, 503, 'application/pdf', busy)).toBeNull();
    expect(refusalPageFor(tab, 403, 'text/html; charset=utf-8', '<p>x</p>')).toBeNull();
    expect(refusalPageFor({ method: 'POST', headers: TAB }, 403, JSON_TYPE, busy)).toBeNull();
    expect(
      refusalPageFor(
        { method: 'GET', headers: { accept: 'application/json' } },
        503,
        JSON_TYPE,
        busy,
      ),
    ).toBeNull();
    expect(refusalPageFor(tab, 500, JSON_TYPE, Readable.from(['x']))).toBeNull();
  });
});
