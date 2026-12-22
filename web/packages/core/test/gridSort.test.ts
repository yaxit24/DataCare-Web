import { describe, expect, it } from 'vitest';
import { nextGridSort, sortGridRows } from '../src/index.js';

describe('sort by a click on a column heading', () => {
  const rows = [
    { t: 'b', w: '10.000' },
    { t: '', w: null },
    { t: 'A', w: '9.500' },
    { t: 'a', w: '9.500' },
  ];
  it('goes ascending, descending, ascending; another column starts ascending', () => {
    const one = nextGridSort(null, 't');
    expect(one).toEqual({ key: 't', dir: 'asc' });
    expect(nextGridSort(one, 't')).toEqual({ key: 't', dir: 'desc' });
    expect(nextGridSort({ key: 't', dir: 'desc' }, 't').dir).toBe('asc');
    expect(nextGridSort({ key: 't', dir: 'asc' }, 'w')).toEqual({ key: 'w', dir: 'asc' });
  });
  it('sorts text without case, numbers by value, blanks first and equal rows in their own order', () => {
    const at = (sort: Parameters<typeof sortGridRows>[1], numeric: boolean) =>
      sortGridRows(rows, sort, numeric).map((r) => rows.indexOf(r));
    expect(at({ key: 't', dir: 'asc' }, false)).toEqual([1, 2, 3, 0]);
    expect(at({ key: 'w', dir: 'asc' }, true)).toEqual([1, 2, 3, 0]);
    expect(at({ key: 'w', dir: 'desc' }, true)).toEqual([0, 2, 3, 1]);
    expect(at(null, false)).toEqual([0, 1, 2, 3]);
  });
});
