import { describe, expect, it } from 'vitest';
import {
  mnemonicLetter,
  mnemonicTarget,
  parseMnemonic,
  REPORT_KEY_ATTRIBUTE,
} from '../lib/reportMnemonic';

const btn = (key: string | null, disabled = false) => ({
  disabled,
  getAttribute: (name: string) => (name === REPORT_KEY_ATTRIBUTE ? key : null),
  getClientRects: () => ({ length: 1 }),
});

describe('RP_ALL button mnemonics (U127)', () => {
  it('parses WinForms captions (RP_ALL.cs:5360 "&Order Report", :4290 "E&xit", "& Making Summ")', () => {
    expect(parseMnemonic('&Order Report')).toEqual({ text: 'Order Report', key: 'O', index: 0 });
    expect(parseMnemonic('E&xit')).toEqual({ text: 'Exit', key: 'X', index: 1 });
    expect(parseMnemonic('& Making Summ')).toEqual({ text: ' Making Summ', key: null, index: -1 });
    expect(parseMnemonic('Bill Wise Adjust')).toEqual({
      text: 'Bill Wise Adjust',
      key: null,
      index: -1,
    });
  });

  it('reads the physical key of Alt+letter only', () => {
    const base = { ctrlKey: false, metaKey: false, shiftKey: false };
    expect(mnemonicLetter({ ...base, altKey: true, code: 'KeyO', key: 'ø' })).toBe('O');
    expect(mnemonicLetter({ ...base, altKey: false, code: 'KeyO' })).toBeNull();
    expect(mnemonicLetter({ ...base, altKey: true, ctrlKey: true, code: 'KeyO' })).toBeNull();
  });

  it('clicks the first enabled button with the letter after the focused one, wrapping (ProcessMnemonic)', () => {
    const a = btn('O');
    const b = btn('O');
    const off = btn('O', true);
    const m = btn('M');
    const c = btn('O');
    const list = [a, b, off, m, c];
    expect(mnemonicTarget(list, 'O', null)).toBe(a);
    expect(mnemonicTarget(list, 'O', a)).toBe(b);
    expect(mnemonicTarget(list, 'O', b)).toBe(c);
    expect(mnemonicTarget(list, 'O', c)).toBe(a);
    expect(mnemonicTarget(list, 'M', a)).toBe(m);
    expect(mnemonicTarget(list, 'Z', a)).toBeNull();
  });
});
