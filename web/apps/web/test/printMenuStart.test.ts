import { describe, expect, it } from 'vitest';
import { printMenuStart } from '../components/PrintMenuButtons';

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
