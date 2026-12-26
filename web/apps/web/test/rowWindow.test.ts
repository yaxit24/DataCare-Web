import { describe, expect, it } from 'vitest';
import { rowRange } from '../lib/rowWindow';

describe('the drawn rows of a long report grid', () => {
  it('draws from the first row while the grid stands at its top', () => {
    expect(rowRange(300, 900, 25, 20000)).toEqual({ start: 0, end: 80 });
  });

  it('covers the view and rows on both sides at every scroll position, down to the last row', () => {
    for (let top = 300; top > -20000 * 25; top -= 777) {
      const { start, end } = rowRange(top, 900, 25, 20000);
      const first = Math.max(0, Math.floor(-top / 25));
      expect(start).toBeLessThanOrEqual(Math.max(0, first - 9));
      expect(end).toBeGreaterThanOrEqual(Math.min(20000, first + 36));
      expect(end - start).toBeLessThan(160);
    }
    expect(rowRange(-20000 * 25 + 900, 900, 25, 20000).end).toBe(20000);
  });

  it('starts at 0 or on an odd row, so the stripes stay on the same rows', () => {
    for (let top = 0; top > -100000; top -= 313) {
      const { start } = rowRange(top, 900, 25, 20000);
      expect(start === 0 || start % 2 === 1).toBe(true);
    }
  });

  it('stays inside the list when it is scrolled past its end or shrinks', () => {
    const { start, end } = rowRange(-900000, 900, 25, 500);
    expect(end).toBe(500);
    expect(start).toBeLessThan(500);
  });
});
