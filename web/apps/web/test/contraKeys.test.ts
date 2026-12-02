import { describe, expect, it } from 'vitest';
import { contraTyped, fineEnter, plainEnter, weekdayOf } from '../lib/contraKeys';

/**
 * U107: TR_CONTRA_KeyPress (TR_CONTRA.cs:2621-2633) runs for every key typed on the Contra and Fine Jv forms: it
 * replaces the key with its upper-case and swallows key 39, the apostrophe.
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

  it('keeps text that is already what the desktop would hold', () => {
    expect(contraTyped('DEPOSIT 12,345.50 - A/C')).toBe('DEPOSIT 12,345.50 - A/C');
    expect(contraTyped('')).toBe('');
  });
});

/**
 * U108: Enter in the fine cells of a Fine Jv grid row, TR_CONTRA.TEXT_ENTRY_KeyDown (TR_CONTRA.cs:2032-2068).
 *
 * Column 5 is CrFine and column 6 DrFine. A row is on one side only: a CR row types in CrFine and its DrFine cell is
 * read-only, a DR row types in DrFine and its CrFine cell is read-only. Enter walks through both cells, so it
 * traverses the counterpart cell, and Enter in DrFine adds the next account row (:2044-2060) or goes to the next row's
 * first cell (:2061-2067).
 */
describe('fineEnter (Enter in a Fine Jv fine cell)', () => {
  const at = (side: 'DR' | 'CR', column: 'cr' | 'dr', value: number, lastRow = true) =>
    fineEnter({ side, column, value, lastRow });

  it("keeps the focus in a CR row's CrFine while it holds zero (:2033-2037)", () => {
    expect(at('CR', 'cr', 0)).toBe('stay');
    expect(at('CR', 'cr', Number.NaN)).toBe('stay');
  });

  it("goes on from a CR row's CrFine to its read-only DrFine once there is a fine (:2038, :2070-2075)", () => {
    expect(at('CR', 'cr', 5.125)).toBe('advance');
  });

  it("walks through a DR row's read-only CrFine whatever it holds (:2033 tests the CR side only)", () => {
    expect(at('DR', 'cr', 0)).toBe('advance');
    expect(at('DR', 'cr', 5.125)).toBe('advance');
  });

  it("keeps the focus in a DR row's DrFine while it holds zero (:2040-2043)", () => {
    expect(at('DR', 'dr', 0, true)).toBe('stay');
    expect(at('DR', 'dr', 0, false)).toBe('stay');
  });

  it('appends the next account row when the last row is left through DrFine (:2044-2060)', () => {
    expect(at('DR', 'dr', 5.125, true)).toBe('append');
    // A CR row is left through its read-only DrFine cell, which holds nothing: the zero rule is for DR rows only.
    expect(at('CR', 'dr', 0, true)).toBe('append');
  });

  it("moves to the next row's first cell when the row is not the last (:2061-2067)", () => {
    expect(at('DR', 'dr', 5.125, false)).toBe('next-row');
    expect(at('CR', 'dr', 0, false)).toBe('next-row');
  });
});

/**
 * Review of PR 391 (U212): a key handler that moves the cursor on Enter must leave the chords to the shell. KeyboardNav
 * submits the form on Ctrl+Enter and Cmd+Enter from any control, and it does nothing for an event a screen has already
 * handled (`defaultPrevented`), so a handler that prevents every Enter takes the shortcut away.
 */
describe('plainEnter (an Enter that moves the cursor)', () => {
  it('is Enter with no modifier', () => {
    expect(plainEnter({ key: 'Enter' })).toBe(true);
    expect(
      plainEnter({ key: 'Enter', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }),
    ).toBe(true);
  });

  it('is not a chord: Ctrl+Enter and Cmd+Enter submit the form, Alt and Shift belong to the shell', () => {
    expect(plainEnter({ key: 'Enter', ctrlKey: true })).toBe(false);
    expect(plainEnter({ key: 'Enter', metaKey: true })).toBe(false);
    expect(plainEnter({ key: 'Enter', altKey: true })).toBe(false);
    expect(plainEnter({ key: 'Enter', shiftKey: true })).toBe(false);
  });

  it('is not another key', () => {
    expect(plainEnter({ key: 'Tab' })).toBe(false);
    expect(plainEnter({ key: 'Escape' })).toBe(false);
    expect(plainEnter({ key: 'd', ctrlKey: true })).toBe(false);
  });
});

/**
 * U216: the header's Day box, TR_CONTRA mDay: `Format(date, "dddd")`, the weekday of the voucher date in full
 * (TR_CONTRA.cs:2369, :2448).
 */
describe('weekdayOf (mDay, TR_CONTRA.cs:2369, :2448)', () => {
  // Counted from 1 January 2026, a Thursday: 1 December is day 335, 334 days on, 334 mod 7 = 5, so a Tuesday.
  it('names the weekday of the voucher date in full, as Format(date, "dddd")', () => {
    expect(weekdayOf('2026-12-01')).toBe('Tuesday');
    expect(weekdayOf('2026-12-02')).toBe('Wednesday');
    expect(weekdayOf('2026-12-06')).toBe('Sunday');
    expect(weekdayOf('2026-12-07')).toBe('Monday');
    expect(weekdayOf('2026-04-01')).toBe('Wednesday');
  });

  it('follows a leap day', () => {
    expect(weekdayOf('2028-02-29')).toBe('Tuesday');
    expect(weekdayOf('2028-03-01')).toBe('Wednesday');
  });

  it('is blank while the date box holds no date', () => {
    expect(weekdayOf('')).toBe('');
    expect(weekdayOf('2026-13-45')).toBe('');
  });
});
