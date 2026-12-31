import { describe, expect, it } from 'vitest';
import {
  nextPrintMenuStop,
  PRINT_MENU_TAB_ORDER,
  printMenuStart,
} from '../components/PrintMenuButtons';

describe('the button the Print Menu starts on (MS_PRINT.cs:398-411)', () => {
  it.each([
    ['P', 'P'],
    ['V', 'V'],
    ['E', 'E'],
    ['', 'E'],
    [null, 'E'],
    [undefined, 'E'],
  ])('PRINT_FORM_BTN %j starts on %s', (value, start) => {
    expect(printMenuStart(value)).toBe(start);
  });
});

describe('the Tab order of the Print Menu (MS_PRINT.cs TabIndex 0-5)', () => {
  it('walks Exit, Print, View, Original, Duplicate, Triplicate and wraps', () => {
    const seen: string[] = [];
    let at: string = 'E';
    for (let i = 0; i < 6; i++) {
      at = nextPrintMenuStop(at, false);
      seen.push(at);
    }
    expect(seen).toEqual(['P', 'V', 'O', 'D', 'T', 'E']);
    expect(PRINT_MENU_TAB_ORDER).toEqual(['E', 'P', 'V', 'O', 'D', 'T']);
  });
  it('Shift+Tab goes back the same way', () => {
    expect(nextPrintMenuStop('E', true)).toBe('T');
    expect(nextPrintMenuStop('O', true)).toBe('V');
  });
  it('from a control that is no stop it starts at Exit (or Triplicate backwards)', () => {
    expect(nextPrintMenuStop(undefined, false)).toBe('E');
    expect(nextPrintMenuStop(null, true)).toBe('T');
  });
});
