import { describe, expect, it } from 'vitest';
import { NO_PRINT_RIGHTS, NO_RIGHTS, PLAIN_TEXT } from '../src/index.js';

/** The one list of the server's refusals in plain words, read by the screens and the API's refusal page (Z10, Z10b). */
describe('PLAIN_TEXT', () => {
  it('words the three refusals the owner reworded (1 Jan 2027)', () => {
    // The operator does not know "the desktop".
    expect(PLAIN_TEXT['csv-not-emitted']).toBe('This section has no CSV. Use Print or Excel.');
    // Shown in every edition, so it names none.
    expect(PLAIN_TEXT['edition-unavailable']).toBe('This screen is not part of your edition.');
  });
  it('says what the desktop says where it has the same refusal', () => {
    expect(NO_RIGHTS).toBe('You Have No Rights.....');
    expect(NO_PRINT_RIGHTS).toBe('You Have No Print Rights.....');
    expect(PLAIN_TEXT['voucher-not-found']).toBe('No Record Found....');
    expect(PLAIN_TEXT['invoice-not-found']).toBe('No Record Found....');
  });
  it('has a sentence, never a code or the desktop, for every code', () => {
    for (const [code, text] of Object.entries(PLAIN_TEXT)) {
      expect(text.trim(), code).not.toBe('');
      expect(text, code).not.toContain(code);
      expect(text, code).not.toMatch(/\bthe desktop\b|\bLite edition\b|DataCareNext/i);
    }
  });
});
