import { describe, expect, it } from 'vitest';
import {
  labelSheetUrl,
  millimetres,
  readLabelPrinter,
  saveLabelPrinter,
} from '../lib/labelPrinter';

const store = (initial: string | null = null) => {
  let value = initial;
  return {
    getItem: () => value,
    setItem: (_key: string, next: string) => {
      value = next;
    },
  };
};

describe('label printer setup of this browser', () => {
  it('a device that was never set up, or holds a broken value, prints the plain sheet', () => {
    for (const saved of [null, 'null', '{', '{"x":"abc","y":null,"dpi":600}']) {
      const printer = readLabelPrinter(store(saved));
      expect(printer).toEqual({ x: 0, y: 0, dpi: 203 });
      expect(labelSheetUrl('BarPrint10', printer)).toBe(
        '/api/stock/tag-print-screen/labels?file=BarPrint10',
      );
    }
  });

  it('keeps what was saved and sends it with the sheet', () => {
    const storage = store();
    expect(saveLabelPrinter({ x: -1.5, y: 2, dpi: 300 }, storage)).toBe(true);
    const printer = readLabelPrinter(storage);
    expect(printer).toEqual({ x: -1.5, y: 2, dpi: 300 });
    expect(labelSheetUrl('Own File', printer, true)).toBe(
      '/api/stock/tag-print-screen/labels?file=Own+File&test=1&x=-1.5&y=2&dpi=300',
    );
  });

  it('says so when the browser does not store it', () => {
    const full = {
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(saveLabelPrinter({ x: 0, y: 0, dpi: 203 }, full)).toBe(false);
  });

  it('millimetres: one decimal, at most 60 either way, 0 for anything else', () => {
    expect(['1.26', '-0.04', '', 'x', '99', '-99'].map(millimetres)).toEqual([
      1.3, 0, 0, 0, 60, -60,
    ]);
  });
});
