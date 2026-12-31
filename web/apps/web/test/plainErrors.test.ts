import { describe, expect, it } from 'vitest';
import { PLAIN_TEXT as CORE_PLAIN_TEXT } from '@datacare/core';
import { bookOfRequest, PLAIN_TEXT, withPlainMessage } from '../lib/plainErrors';

const refusal = { error: 'book-unavailable' };
const save = { method: 'POST', guarded: true };

describe('a book taken out of use while an entry waits (B359)', () => {
  it('is told in a sentence that names the book', () => {
    const book = bookOfRequest('/sales', JSON.stringify({ coBook: 'SL', lines: [] }));
    expect(withPlainMessage(409, refusal, { ...save, book })).toEqual({
      error: 'book-unavailable',
      message: 'Book SL is not in use. Please select another book.',
    });
  });
  it('finds the book of a request without a body in its address', () => {
    expect(bookOfRequest('/vouchers/neighbour?coBook=PR&vchNo=1', undefined)).toBe('PR');
  });
  it('is still a sentence when the request names no book', () => {
    expect(bookOfRequest('/sales', 'no json')).toBeUndefined();
    expect(bookOfRequest('/sales', 'null')).toBeUndefined();
    expect(withPlainMessage(409, refusal, save).message).toBe(
      'This book is not in use. Please select another book.',
    );
  });
  it('leaves a text of the server as it is', () => {
    const said = { ...refusal, message: 'Said already.' };
    expect(withPlainMessage(409, said, save)).toBe(said);
  });
});

/** The refusals a Lite operator met as a bare code (Z10). */
const LITE_BARE = [
  'book-unavailable',
  'company-unavailable',
  'year-unavailable',
  'location-unavailable',
  'scope-mismatch',
  'scope-incomplete',
  'edition-unavailable',
  'forbidden',
  'missing-fields',
  'session-expired',
  'session-revoked',
  'last-day-lock-invalid',
  'password-reset-required',
  'user-not-found',
  'invalid-form-rights',
  'account-not-found',
  'invalid-date',
  'voucher-not-found',
  'sale-not-found',
  'sales-return-not-found',
  'contra-not-found',
  'purchase-return-not-found',
  'bill-not-found',
  'tag-opening-not-found',
  'order-not-found',
  'tag-image-not-found',
  'no-bills',
  'no-zoom-target',
  'csv-not-emitted',
  'pdf-renderer-busy',
  'pdf-render-timeout',
  'pdf-renderer-unavailable',
  'pdf-too-large',
  'html-too-large',
  'report-too-large-for-pdf',
  'order-report-spec-unavailable',
  'internal-error',
  'session-command-conflict',
  'preview-snapshot-conflict',
  'book-data-type-unavailable',
  'data-type-not-allowed',
  'feature-unavailable',
];
const STATUS: Record<string, number> = {
  'session-expired': 401,
  'session-revoked': 401,
  'pdf-renderer-busy': 503,
  'pdf-render-timeout': 503,
  'pdf-renderer-unavailable': 503,
  'order-report-spec-unavailable': 503,
  'internal-error': 500,
};
const FALLBACK = /^The server (refused|could not finish) this/;

describe('every refusal in plain words (Z10)', () => {
  it.each(LITE_BARE)('%s reads as a sentence of its own, not the code', (code) => {
    const told = withPlainMessage(STATUS[code] ?? 409, { error: code }, save);
    expect(typeof told.message).toBe('string');
    expect(told.message.trim()).not.toBe('');
    expect(told.message).not.toBe(code);
    expect(told.message).not.toContain(code);
    expect(told.message).not.toMatch(FALLBACK);
    expect(told.error).toBe(code);
  });
  it('has a text for every listed code that is neither worded apart nor signed out', () => {
    const apart = ['book-unavailable', 'forbidden', 'session-expired', 'session-revoked'];
    for (const code of LITE_BARE.filter((c) => !apart.includes(c)))
      expect(PLAIN_TEXT[code], code).toBeTruthy();
  });
  it("uses the desktop's own words where the desktop has the same refusal", () => {
    expect(withPlainMessage(403, { error: 'forbidden', action: 'update' }, save).message).toBe(
      'You Have No Rights.....',
    );
    expect(withPlainMessage(403, { error: 'forbidden', action: 'print' }, save).message).toBe(
      'You Have No Print Rights.....',
    );
    expect(withPlainMessage(400, { error: 'invalid-date' }, save).message).toBe(
      'Date Not Valid...',
    );
    expect(withPlainMessage(404, { error: 'voucher-not-found' }, save).message).toBe(
      'No Record Found....',
    );
    expect(withPlainMessage(404, { error: 'bill-not-found' }, save).message).toBe(
      'This Bill Record Is Not Found...',
    );
  });
  it('treats a message that only repeats the code as no message', () => {
    const told = withPlainMessage(
      409,
      { error: 'year-unavailable', message: 'year-unavailable' },
      save,
    );
    expect(told.message).toBe(PLAIN_TEXT['year-unavailable']);
  });
  it("finds the code in Fastify's own body, where it is the message", () => {
    const body = { statusCode: 409, error: 'Conflict', message: 'book-data-type-unavailable' };
    expect(withPlainMessage(409, body, save).message).toBe(
      PLAIN_TEXT['book-data-type-unavailable'],
    );
  });
  it('signs out on an expired or ended session too', () => {
    for (const error of ['session-expired', 'session-revoked'])
      expect(withPlainMessage(401, { error }, { method: 'GET', guarded: false }).message).toBe(
        'You are signed out. Sign in again in a new tab, then try again here.',
      );
  });
  it('puts any other bare code in a sentence that keeps the code', () => {
    expect(withPlainMessage(400, { error: 'invalid-query' }, save).message).toBe(
      'The server refused this (invalid-query). Reload the page and try again; report it if it happens again.',
    );
    expect(
      withPlainMessage(404, { error: 'not-found' }, { method: 'GET', guarded: false }).message,
    ).toBe(
      'The server refused this (not-found). Reload the page and try again; report it if it happens again.',
    );
    expect(withPlainMessage(500, { error: 'route-policy-missing' }, save).message).toMatch(
      /^The server could not finish this \(route-policy-missing\)\./,
    );
  });
  it('does not claim nothing was saved for a code nobody has worded yet (Z10b)', () => {
    for (const method of ['POST', 'PUT', 'DELETE'])
      expect(
        withPlainMessage(409, { error: 'some-new-code' }, { method, guarded: true }).message,
      ).not.toContain('Nothing was saved');
  });
  it("reads the list from @datacare/core, with the owner's three wordings (Z10b)", () => {
    expect(PLAIN_TEXT).toBe(CORE_PLAIN_TEXT);
    expect(withPlainMessage(400, { error: 'csv-not-emitted' }, save).message).toBe(
      'This section has no CSV. Use Print or Excel.',
    );
    expect(withPlainMessage(403, { error: 'edition-unavailable' }, save).message).toBe(
      'This screen is not part of your edition.',
    );
  });
  it("leaves the server's own sentence, and a fault page without a code, as before", () => {
    const said = { error: 'invalid-input', message: 'Enter a rate.' };
    expect(withPlainMessage(400, said, save)).toBe(said);
    expect(
      withPlainMessage(500, { error: 'Internal Server Error', message: 'boom' }, save).error,
    ).toBe('server-error');
  });
});
