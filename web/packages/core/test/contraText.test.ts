import { describe, expect, it } from 'vitest';
import { contraTyped } from '../src/contraText.js';

/**
 * U107: TR_CONTRA_KeyPress (TR_CONTRA.cs:2621-2633) runs for every key typed on the Contra and Fine Jv forms: it
 * replaces the key with its upper-case and swallows key 39, the apostrophe. The expected values below come from that
 * handler, not from the code under test.
 */
describe('contraTyped (TR_CONTRA_KeyPress)', () => {
  it('upper-cases every typed letter', () => {
    expect(contraTyped("k2 bank's side")).toBe('K2 BANKS SIDE');
    expect(contraTyped('from Cash a/c 12')).toBe('FROM CASH A/C 12');
  });

  it('refuses the apostrophe wherever it is typed', () => {
    expect(contraTyped("'")).toBe('');
    expect(contraTyped("o'brien's")).toBe('OBRIENS');
  });

  it('keeps text that is already what the desktop would hold, so applying it twice changes nothing', () => {
    for (const held of ['DEPOSIT 12,345.50 - A/C', '', 'A/C 12']) {
      expect(contraTyped(held)).toBe(held);
      expect(contraTyped(contraTyped(held))).toBe(held);
    }
  });

  it('touches nothing but case and the apostrophe', () => {
    expect(contraTyped('a-b_c.d,e/f (g) 1+2=3 "q" `t`')).toBe('A-B_C.D,E/F (G) 1+2=3 "Q" `T`');
  });
});
