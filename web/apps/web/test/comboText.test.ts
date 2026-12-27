import { describe, expect, it } from 'vitest';
import { comboText } from '../lib/comboText';

describe('comboText (U387)', () => {
  const states = ['', 'Goa', 'Gujarat'];
  it("takes the list's writing of a typed value", () => {
    expect(comboText('GUJARAT', states)).toBe('Gujarat');
    expect(comboText(' goa ', states)).toBe('Goa');
  });
  it('leaves a blank and a value outside the list alone', () => {
    expect(comboText('', states)).toBe('');
    expect(comboText('GUJ', states)).toBe('GUJ');
  });
});
